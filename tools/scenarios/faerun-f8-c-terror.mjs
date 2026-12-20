/**
 * Heroes of Faerun F8 lot C: Boon of Terror, « Flee, Fools! » (`boon-of-terror`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ».
 * The Lanceur carries the boon, the Cible (the foe) is the creature whose turn starts.
 *  - the Cible NOT Frightened starts its turn within 60 feet: no window;
 *  - the Cible Frightened starts its turn at 20 feet, seen: the Reaction window opens for the Lanceur; accepted, the Wisdom save is rigged to
 *    fail: the Cible flees at once (farther from the Lanceur, its Action and Bonus Action spent), the item's use is spent;
 *  - the use already spent: the next time the Frightened Cible starts its turn, no window.
 * Not played here: Total Cover and the 60-foot limit (read on the declaration's facts).
 * Restores: lent items, positions, statuses, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, watchWindows, yes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 C — Boon of Terror: Flee, Fools! (window when a Frightened creature starts its turn, flight on a failed save, one use)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [lead, foe] ) {
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp));
      for ( const s of ["frightened", "prone"] ) ctx.restore(() => ctx.call("set-status", { tokenId: t.id, statusId: s, active: false }).catch(() => {}));
    }
    const home = await ctx.position(lead);
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + 4 * grid, y: home.y, elevation: 0 });
    const boon = (await lend(ctx, lead, HOF("hofBoonofTerror0"))).itemId;
    await pause(1000);
    const uses = () => script(`const i = canvas.tokens.get(args.t).actor.items.get(args.i); return { spent: i.system.uses.spent, max: i.system.uses.max };`, { t: lead.id, i: boon });
    const gap = async () => { const l = await ctx.position(lead); const f = await ctx.position(foe); return Math.round(Math.hypot(f.x - l.x, f.y - l.y) / grid); };
    const fight = await combatWith(ctx, [[lead, 20], [foe, 10]]);
    const isTerror = w => /Flee, Fools|starts its turn/i.test(`${w.title} ${w.text}`);

    // 1. Not Frightened: nothing.
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn");
    let watch = watchWindows(ctx, () => null);
    ctx.expect(await fight.turnOf(foe), "the Cible's turn");
    await pause(2500);
    let seen = await watch.stop();
    ctx.expect(!seen.some(isTerror), `the Cible not Frightened starts its turn: no window (${seen.map(w => w.title).join(" | ") || "none"})`);

    // 2. Frightened, in range, seen: the window; accepted, the save fails, the flight.
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn again");
    await ctx.call("set-status", { tokenId: foe.id, statusId: "frightened", active: true });
    await pause(800);
    const before = await gap();
    await ctx.engine("rigD20", { sequence: [1, 1, 1, 1, 1, 1] });
    watch = watchWindows(ctx, (w, buttons) => isTerror(w) ? yes(buttons) : null);
    ctx.expect(await fight.turnOf(foe), "the Cible's turn (Frightened)");
    await pause(9000);
    seen = await watch.stop();
    await unrig(ctx);
    ctx.log(`windows: ${JSON.stringify(seen.map(w => ({ t: w.title, b: w.buttons, a: w.answered })))}`);
    ctx.expect(seen.some(w => isTerror(w) && w.answered), "the Frightened Cible at 20 feet, seen: the Reaction window opens and is accepted");
    const after = await gap();
    ctx.expect(after > before, `the failed save: the Cible flees at once (${before} -> ${after} squares)`);
    const budget = await fight.budgetOf(foe);
    ctx.log(`Cible budget: ${JSON.stringify(budget)}`);
    ctx.expect((budget.action === 0) && (budget.bonus === 0), "its Action and Bonus Action are spent");
    const u = await uses();
    ctx.expect(u.spent === 1, `the item's use is spent (${JSON.stringify(u)})`);

    // 3. Use spent: no window.
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn, round 3");
    await ctx.call("move-token", { tokenId: foe.id, x: home.x + 4 * grid, y: home.y, elevation: 0 });
    watch = watchWindows(ctx, () => null);
    ctx.expect(await fight.turnOf(foe), "the Cible's turn, round 3");
    await pause(2500);
    seen = await watch.stop();
    ctx.expect(!seen.some(isTerror), "the use already spent: no window");
    await ctx.endCombat();
  }
};
