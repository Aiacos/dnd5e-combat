/**
 * ROLLS page, ROL-40: half cover adds +2 to a Dexterity save that targets its creature without an area, judged from the author; a
 * spell that ignores cover gets none. Proved by difference on the same pair (Ensorceleur → Zombi): each save is rolled with the
 * Guerrier at his place, then with the Guerrier between the two (the cell the engine's own rule picks, as in scenario `abri`), and
 * the save's modifier (total minus the kept d20) is compared:
 *  - a synthetic Dexterity save feature (one creature, no area): exactly +2 more with the Guerrier between;
 *  - opposite: the same feature with a Wisdom save: no difference;
 *  - opposite: Sacred Flame (shipped with `saveIgnoresCover`, a Dexterity save): no difference.
 * Not played here: three-quarters cover (+5) and an area's save (left to the pure test of `dexSaveTakesCover`).
 * Put back: the Guerrier's place, the lent items, the Zombi's Hit Points.
 */
import { coveringCell } from "./abri.mjs";

const SAVE_ID = "essai-sauvegarde-abri";
const SAVE_ACTIVITY = "essaiSauvAbri001";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";

/** On the GM's client: the saves posted after `p.since` — ability, formula, total, kept d20, and the modifier (total − d20). */
const SAVES_AFTER = `
  const all = game.messages.contents;
  const from = all.findIndex(m => m.id === p.since);
  return all.slice(from + 1).filter(m => m.type === "save").map(m => {
    const roll = m.rolls?.[0];
    const d20 = roll?.dice?.[0]?.total ?? null;
    return { actor: m.speaker?.actor ?? null, ability: m.system?.ability ?? null, formula: roll?.formula ?? null, total: roll?.total ?? null,
      d20, mod: (Number.isFinite(roll?.total) && Number.isFinite(d20)) ? roll.total - d20 : null };
  });`;

export default {
  name: "rolls spec — half cover: +2 on a Dexterity save that targets its creature, judged from the author; none on Wisdom nor for Sacred Flame",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Ensorceleur", "Zombi", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const script = async (code, args) => (await ctx.call("run-script", { code: `const p = ${JSON.stringify(args ?? {})};\n${code}` }))?.result;
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const home = { x: guerrier.x, y: guerrier.y };
    const place = async (x, y) => {
      const moved = await ctx.call("move-token", { tokenId: guerrier.id, x, y });
      if ( !moved?.moved ) throw new Error(`Guerrier not moved to ${x},${y}`);
    };
    ctx.restore(() => place(home.x, home.y));

    const lend = async ability => {
      const itemData = { name: `Test: ${ability} save`, type: "feat", img: "icons/svg/upgrade.svg",
        system: { identifier: SAVE_ID, activities: { [SAVE_ACTIVITY]: { _id: SAVE_ACTIVITY, type: "save", name: "Save",
          activation: { type: "action", value: 1 }, target: { affects: { type: "creature", count: "1" } },
          save: { ability: [ability], dc: { calculation: "", formula: "13" } }, damage: { parts: [] } } } } };
      await ctx.call("upsert-actor-item", { actorId: sorc.actorId, itemData, match: { path: "system.identifier", value: SAVE_ID } });
      return ctx.itemId(sorc.id, SAVE_ID);
    };
    ctx.restore(async () => {
      const id = await ctx.itemId(sorc.id, SAVE_ID).catch(() => null);
      if ( id ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: sorc.actorId, itemId: id });
    });

    const size = await ctx.gridSize();
    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size });
    if ( !cell ) { ctx.log("no free cell between the Ensorceleur and the Zombi where the Guerrier gives cover: not applicable"); return; }
    ctx.log(`Guerrier between at ${cell.x},${cell.y} (Ensorceleur ${sorc.x},${sorc.y} → Zombi ${zombi.x},${zombi.y}); at his place ${home.x},${home.y}`);

    const saveOf = async itemId => {
      const used = await ctx.use({ tokenId: sorc.id, itemId, targetTokenIds: [zombi.id] });
      await ctx.settle(used.usageMessageId);
      const saves = await script(SAVES_AFTER, { since: used.usageMessageId });
      return (saves ?? []).find(s => s.actor === zombi.actorId) ?? null;
    };
    const coverLines = async () => (await ctx.engineLog()).filter(l => l.includes("to the Dexterity saving throw")).length;
    /** The save at the Guerrier's place, then with him between: both saves, the difference of modifiers, the engine's cover lines. */
    const pair = async itemId => {
      await place(home.x, home.y);
      const open = await saveOf(itemId);
      const lines0 = await coverLines();
      await place(cell.x, cell.y);
      const covered = await saveOf(itemId);
      const lines = (await coverLines()) - lines0;
      const diff = (Number.isFinite(open?.mod) && Number.isFinite(covered?.mod)) ? covered.mod - open.mod : null;
      ctx.log(`at his place ${JSON.stringify(open)}; between ${JSON.stringify(covered)}; engine cover lines ${lines}`);
      return { open, covered, diff, lines };
    };

    const dex = await pair(await lend("dex"));
    ctx.expect(dex.open?.ability === "dex" && dex.covered?.ability === "dex", "ROL-40: the Zombi rolls a Dexterity save both times");
    ctx.expect(dex.diff === 2, `ROL-40: the Guerrier between the author and the Zombi: exactly +2 on the save (${dex.open?.mod} → ${dex.covered?.mod})`);

    const wis = await pair(await lend("wis"));
    ctx.expect(wis.covered?.ability === "wis", "ROL-40: opposite — the Zombi rolls a Wisdom save");
    ctx.expect(wis.diff === 0, `ROL-40: opposite — no difference on a Wisdom save (${wis.open?.mod} → ${wis.covered?.mod})`);

    const flame = await ctx.ensureItem(sorc, `${PHB}phbsplSacredFlam`, { system: { method: "atwill" } });
    const sacred = await pair(flame);
    ctx.expect(sacred.covered?.ability === "dex", "ROL-40: Sacred Flame asks a Dexterity save");
    ctx.expect(sacred.diff === 0, `ROL-40: opposite — Sacred Flame ignores cover, no difference (${sacred.open?.mod} → ${sacred.covered?.mod})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
