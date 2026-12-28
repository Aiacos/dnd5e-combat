/**
 * Core#488 — Inspiring Smite (Oath of Glory 3) in the Arène des sorts, lent to the Lanceur from the Player's Handbook with a pool of 20
 * (a fixed formula: the shares are read exactly) and no Channel Divinity cost. The paladin divides the total as they like.
 *  1. The Allié and the Lanceur chosen: the distribution is asked; 15 and 5 are given as answered.
 *  2. The window validated as it stands: the even split it proposes, 10 and 10.
 *  3. A share of 0: the Allié gets the 20, the Lanceur nothing.
 *  4. The Allié already has 30 temporary Hit Points and is given 15: it keeps 30 (they do not add up, the higher stays).
 *  5. Opposite: one creature chosen: nothing to divide, no question, it gets the 20.
 * The real formula, the Channel Divinity cost and the player's own windows: `issue-488-inspiring-smite-player`.
 * Put back: the lent item, the temporary Hit Points.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { script } from "../lib/faerun-f8.mjs";

const ACTIVITY = "oBkPCmC2KsH2WUJp";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Core#488 — Inspiring Smite: the paladin divides the Temporary Hit Points",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const caster = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const temp = t => script(ctx, `return Number(canvas.tokens.get(args.t).actor.system.attributes.hp.temp) || 0;`, { t: t.id });
    const setTemp = (t, value) => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.temp": args.value }); return true;`, { t: t.id, value });
    for ( const t of [caster, ally] ) {
      const was = await temp(t);
      ctx.restore(() => setTemp(t, was));
    }
    const smite = await ctx.ensureItem(caster, "Compendium.dnd-players-handbook.classes.Item.phbpdnInspiringS");
    await script(ctx, `await canvas.tokens.get(args.t).actor.items.get(args.i).update({ ["system.activities." + args.a]: {
      "consumption.targets": [], "healing.custom": { enabled: true, formula: "20" } } }); return true;`, { t: caster.id, i: smite, a: ACTIVITY });

    /** Uses the feature on the creatures ticked; the distribution window, if any, gets `amounts` (by name) or is validated as it stands. */
    const inspire = async (tokens, amounts=null, held=0) => {
      await setTemp(caster, 0);
      await setTemp(ally, held);
      const known = ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);
      let window = null;
      const casting = ctx.engine("castPicked", { tokenId: caster.id, itemId: smite, activityId: ACTIVITY, targetIds: tokens.map(t => t.id) });
      casting.catch(() => {});
      for ( const stop = Date.now() + 10000; !window && (Date.now() < stop); ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true });
        window = (r?.windows ?? []).find(d => (d.fields ?? []).some(f => /^t\d$/.test(f.name ?? ""))) ?? null;
      }
      // The fields follow the order of the creatures given.
      if ( window ) await ctx.call("answer-dialog", { id: window.id, button: "ok", ...(amounts ? { fields: Object.fromEntries(amounts.map((n, i) => [`t${i}`, n])) } : {}) });
      await casting;
      await pause(2500);
      return { asked: !!window, ally: await temp(ally), caster: await temp(caster) };
    };

    const uneven = await inspire([ally, caster], [15, 5]);
    ctx.expect(uneven.asked, "two creatures: the distribution is asked");
    ctx.expect((uneven.ally === 15) && (uneven.caster === 5), `the shares answered are given: 15 and 5 (${JSON.stringify(uneven)})`);

    const even = await inspire([ally, caster]);
    ctx.expect((even.ally === 10) && (even.caster === 10), `validated as proposed: 10 and 10 (${JSON.stringify(even)})`);

    const zero = await inspire([ally, caster], [20, 0]);
    ctx.expect(zero.asked && (zero.ally === 20) && (zero.caster === 0), `a share of 0: 20 and nothing (${JSON.stringify(zero)})`);

    const kept = await inspire([ally, caster], [15, 5], 30);
    ctx.expect(kept.asked && (kept.ally === 30) && (kept.caster === 5), `30 already held, 15 given: 30 stay (${JSON.stringify(kept)})`);

    const alone = await inspire([ally]);
    ctx.expect(!alone.asked && (alone.ally === 20) && (alone.caster === 0), `opposite: one creature, no question, the whole 20 (${JSON.stringify(alone)})`);
  }
};
