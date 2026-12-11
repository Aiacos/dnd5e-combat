/**
 * ROLLS spec (prive/specs/ROLLS.md), ROL-36, the target Heightened Spell chooses. The Ensorceleur (level 5 for the scenario, with
 * Font of Magic and Heightened Spell lent from the Player's Handbook) casts Burning Hands, Heightened, over the Guerrier (an ally,
 * next to him) and the Bandit (an enemy, behind the Guerrier): the ally is passed over, the first hostile target's save has
 * Disadvantage, the ally's has not. The Bandit carries the engine's mark for later saves against the same spell (what a repeated save
 * reads).
 * Level, positions, Hit Points, points, flags and lent items put back.
 */
const MODULE_ID = "dnd5e-combat";
const CLASSES = "dnd-players-handbook.classes";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "rolls spec — Heightened Spell: the first hostile target, not an ally before it",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Ensorceleur", "Bandit", "Guerrier"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const sorc = await ctx.token("Ensorceleur");
    const bandit = await ctx.token("Bandit");
    const fighter = await ctx.token("Guerrier");
    const grid = await ctx.gridSize();
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {})); return r; };
    await setting("successAtCost", false);
    await setting("heroicInspiration", "off");
    await setting("legendaryResistance", "never");
    for ( const t of [sorc, bandit, fighter] ) {
      const pos = await ctx.position(t);
      const hp = await ctx.hp(t);
      ctx.restore(async () => {
        await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation ?? 0 }).catch(() => {});
        await ctx.setHp(t, hp);
      });
    }
    const lend = async id => {
      const uuid = `Compendium.${CLASSES}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: sorc.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: sorc.actorId, itemId: r.id }).catch(() => {}));
      return r.id;
    };
    const cls = await ctx.itemId(sorc.id, "sorcerer");
    const level0 = (await ctx.call("get-actor", { actorId: sorc.actorId })).items.find(i => i._id === cls)?.system?.levels ?? 1;
    ctx.restore(() => ctx.call("upsert-actor-item", { actorId: sorc.actorId, itemData: { "system.levels": level0 }, match: { path: "_id", value: cls } }).catch(() => {}));
    await ctx.call("upsert-actor-item", { actorId: sorc.actorId, itemData: { "system.levels": 5 }, match: { path: "_id", value: cls } });
    await lend("phbscrFontOfMagi");
    const heightened = await lend("phbmmoHeightened");
    const hands = await ctx.itemId(sorc.id, "burning-hands");
    ctx.restore(() => ctx.call("update-actor", { actorId: sorc.actorId, actorData: { [`flags.${MODULE_ID}.-=metamagic`]: null } }).catch(() => {}));
    const banditFlags0 = JSON.stringify((await ctx.call("get-scene-object", { type: "Token", objectId: bandit.id })).data?.delta?.flags?.[MODULE_ID]?.heightened ?? null);
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: bandit.id, data: { [`delta.flags.${MODULE_ID}.-=heightened`]: null } }).catch(() => {}));

    const g = await ctx.position(sorc);
    await ctx.call("move-token", { tokenId: fighter.id, x: g.x, y: g.y + grid, elevation: 0 });
    await ctx.call("move-token", { tokenId: bandit.id, x: g.x, y: g.y + 2 * grid, elevation: 0 });
    await pause(1000);
    await ctx.use({ tokenId: sorc.id, itemId: heightened, consume: true, usageConfig: { [MODULE_ID]: { confirmed: true } } });
    await pause(1500);
    const boxes = [await ctx.box(fighter), await ctx.box(bandit)];
    const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
    const w = Math.max(...boxes.map(b => b.x + b.width)) - x, h = Math.max(...boxes.map(b => b.y + b.height)) - y;
    const since = await ctx.lastMessageId();
    const u = await ctx.use({ tokenId: sorc.id, itemId: hands, activityType: "save", area: { shape: "rectangle", x, y, width: w, height: h },
      usageConfig: { [MODULE_ID]: { confirmed: true, autoReact: "none" } } });
    if ( u.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: u.regionId }).catch(() => {}));
    const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 });
    await pause(1500);
    const msgs = await ctx.messagesSince(since);
    const formulaOf = name => msgs.find(m => (m.type === "save") && (m.alias === name))?.rolls?.[0]?.formula ?? "";
    const names = (r?.targets ?? []).map(t => t.name);
    ctx.expect(names.includes("Guerrier") && names.includes("Bandit"), `ROL-36: both are targets (${names.join(", ")})`);
    ctx.expect(/dis|kl/.test(formulaOf("Bandit")), `ROL-36: the first hostile target, the Bandit, saves with Disadvantage (${formulaOf("Bandit")})`);
    ctx.expect(formulaOf("Guerrier") && !/dis|kl/.test(formulaOf("Guerrier")), `ROL-36: the ally is passed over — the Guerrier's save is plain (${formulaOf("Guerrier")})`);
    const mark = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      const own = data.delta?.flags?.[MODULE_ID]?.heightened ?? null;
      const linked = data.actorLink ? (await ctx.call("get-actor", { actorId: data.actorId })).flags?.[MODULE_ID]?.heightened ?? null : null;
      return own ?? linked;
    };
    const bm = await mark(bandit);
    const fm = await mark(fighter);
    ctx.log(`Bandit's mark before: ${banditFlags0}`);
    ctx.expect(!!bm && Object.values(bm).some(Boolean), `ROL-36: the Bandit carries the mark repeated saves read (${JSON.stringify(bm)})`);
    ctx.expect(!fm || !Object.values(fm).some(Boolean), `ROL-36: the Guerrier carries none (${JSON.stringify(fm)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
