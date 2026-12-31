/**
 * Heroes of Faerun F1, part A, piece 2: a paid reroll (`rollBonus.reroll`, here Indomitable: "1d20 + Fighter level") of a saving
 * throw rolled with Advantage or Disadvantage replaces ONE of the two d20s — the lowest, the chooser's best pick — and the roll
 * keeps the higher (Advantage) or the lower (Disadvantage) of the two afterwards; the bonus comes on top. The kept die used to
 * be replaced, the other one ignored. "Arène de test": the Mage casts Command (Wisdom save) on the Guerrier, who carries
 * Indomitable; the dice are rigged (`rigD20`, a sequence), the Advantage / Disadvantage comes from a synthetic effect on his
 * Wisdom saves.
 *  - Advantage, d20s 9 and 4 (kept 9), reroll 6: the 4 is replaced, the 9 stays — the card says old 4 / kept 9, the total gains
 *    only the bonus (the old computation replaced the 9 by the 6: bonus − 3);
 *  - Disadvantage, d20s 9 and 14 (kept 9), reroll 15: the 9 is replaced, the lower of 14 and 15 is kept — total + 5 + bonus (the
 *    old computation: + 6 + bonus);
 *  - no Advantage nor Disadvantage, d20 9, reroll 6: the die is replaced, as it always was (bonus − 3): the control.
 * Each time the reroll card is ONE d20 ("1d20 + bonus") and the resolution's save total follows the card.
 * The order of Command is set on the card (`order: "halt"`): a failed save would otherwise open the "Which order?" window, which
 * times out into "Approach" during the next scenario and walks the Guerrier away (seen 2026-12-23 to 12-31 before the Rogue's).
 * A failed save: the order's effect is waited for, so the clean-up removes it instead of racing it.
 * Restores effects, lent items, positions, HP.
 */
import { answerChoice, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const INDOMITABLE = "Compendium.dnd-players-handbook.classes.Item.phbftrIndomitabl";
const MODE_EFFECT = "Essai : mode des sauvegardes de Sagesse";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const accept = buttons => buttons[1]?.action ?? null;

export default {
  name: "faerun F1 — relance payée avec l'Avantage ou le Désavantage : un seul d20 est relancé (Inflexible)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Guerrier", "Mage"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const fighter = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [fighter, mage] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(fighter.id);
    const clean = async () => {
      await ctx.removeEffectsFrom(fighter, "command").catch(() => {});
      await ctx.removeEffectsNamed(fighter, /^(Command|Injonction)/i).catch(() => {});
      await ctx.removeEffectsNamed(fighter, new RegExp(MODE_EFFECT)).catch(() => {});
      await ctx.setHp(fighter, 999).catch(() => {});
    };
    ctx.restore(async () => {
      await clean();
      for ( const t of [fighter, mage] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (4 * grid), y: home.y, elevation: 0 });
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    const indomitable = (await lend(ctx, fighter, INDOMITABLE, { system: { uses: { max: "1", spent: 0 } } })).itemId;
    const levels = (await ctx.call("run-script", { code: `return canvas.tokens.get(args.t)?.actor?.getRollData()?.classes?.fighter?.levels ?? null;`, args: { t: fighter.id } }))?.result;
    ctx.expect(Number.isInteger(levels) && levels > 0, `the Guerrier has fighter levels (${levels})`);
    await pause(800);

    const d20sOf = id => ctx.call("run-script", { code: `const r = game.messages.get(args.id)?.rolls?.[0]; return r ? { formula: r.formula, total: r.total, d20: r.dice.filter(d => d.faces === 20).map(d => d.results.map(x => x.result)) } : null;`, args: { id } }).then(r => r?.result ?? null);

    /** One Command on the Guerrier, `dice` rigged for his save, the reroll question accepted with the new die `reroll`. */
    const play = async ({ mode, dice, reroll }) => {
      await clean();
      if ( mode ) {
        await ctx.call("upsert-embedded-effect", { documentType: "Actor", id: fighter.actorId, effectData: { name: MODE_EFFECT, img: "icons/svg/upgrade.svg",
          transfer: false, disabled: false, changes: [{ key: "system.abilities.wis.save.roll.mode", value: mode, type: "add", phase: "initial" }] } });
      }
      await ctx.call("upsert-actor-item", { actorId: fighter.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: indomitable } });
      await pause(800);
      const known = await openDialogs(ctx);
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const u = await ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { order: "halt" } } });
      const asked = await answerChoice(ctx, /Indomitable|Inflexible/i, accept, { ms: 15000, known, before: () => ctx.engine("rigD20", { face: reroll, count: 1 }) });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2000);
      if ( r?.targets?.find(t => t.name === "Guerrier")?.save?.success === false ) {
        let ordered = false;
        for ( const until = Date.now() + 10000; !ordered && (Date.now() < until); ) {
          ordered = (await ctx.effects(fighter)).some(e => e.flags?.[MODULE_ID]?.order);
          if ( !ordered ) await pause(400);
        }
        ctx.expect(ordered, "failed save against Command: the order's effect is placed before the clean-up");
      }
      const msgs = await ctx.messagesSince(since);
      const saveMsg = msgs.find(m => (m.type === "save") && (m.alias === "Guerrier"));
      const cardMsg = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.reroll);
      return { asked, r, save: saveMsg ? await d20sOf(saveMsg.id) : null, card: cardMsg ? await d20sOf(cardMsg.id) : null,
        flag: cardMsg?.flags?.[MODULE_ID]?.rollBonus ?? null, final: r?.targets?.find(t => t.name === "Guerrier")?.save ?? null };
    };

    const check = (label, p, { dice, reroll, replaced, kept, delta }) => {
      ctx.expect(!!p.save && JSON.stringify(p.save.d20) === JSON.stringify([dice]), `${label}: the saving throw has the forced d20s (${JSON.stringify(p.save?.d20)})`);
      if ( !ctx.expect(!!p.asked && !!p.flag, `${label}: the Inflexible reroll is offered and played`) ) return;
      ctx.expect(p.card?.d20?.length === 1 && p.card.d20[0].length === 1 && /^1d20/.test(p.card.formula.replace(/\s+/g, "")), `${label}: the reroll card is a single d20 (${p.card?.formula})`);
      const bonus = p.flag.reroll.new - reroll;
      ctx.expect(bonus === levels, `${label}: the bonus is the fighter level (${bonus} / ${levels})`);
      ctx.expect(p.flag.reroll.old === replaced, `${label}: the rerolled d20 is the ${replaced} (${p.flag.reroll.old})`);
      if ( kept !== undefined ) ctx.expect(p.flag.reroll.kept === kept, `${label}: the d20 then kept is the ${kept} (${p.flag.reroll.kept})`);
      ctx.expect(p.flag.added === delta + levels, `${label}: the total gains ${delta} + ${levels} (${p.flag.added})`);
      ctx.expect(p.final?.total === p.save.total + p.flag.added, `${label}: the resolution's save follows the card (${p.save.total} + ${p.flag.added} = ${p.save.total + p.flag.added}; ${p.final?.total})`);
    };

    // Advantage: 9 and 4 (kept 9); the 4 is replaced by a 6, the 9 stays.
    check("Advantage", await play({ mode: 1, dice: [9, 4], reroll: 6 }), { dice: [9, 4], reroll: 6, replaced: 4, kept: 9, delta: 0 });
    // Disadvantage: 9 and 14 (kept 9); the 9 is replaced by a 15, the lower of 14 and 15 is kept.
    check("Disadvantage", await play({ mode: -1, dice: [9, 14], reroll: 15 }), { dice: [9, 14], reroll: 15, replaced: 9, kept: 14, delta: 5 });
    // Control: a single d20 (9), replaced by a 6.
    check("No mode", await play({ mode: 0, dice: [9], reroll: 6 }), { dice: [9], reroll: 6, replaced: 9, kept: undefined, delta: -3 });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
