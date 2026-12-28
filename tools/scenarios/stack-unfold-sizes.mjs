/**
 * Setting `stackUnfold` (on by default) — the dynamic stack and sizes (core/table/stack-unfold.mjs `unfoldSlots`): a Medium
 * creature under a Large one that flies over it. On the GM's client and on a real player's (« claude player », the Wizard in hand);
 * real pointer events.
 *  1. the pointer rests on the small one's square: the pile unfolds, the small one at the bottom, the large one above;
 *  2. the large chip is raised by more than a plain step: the small one keeps a band of its own under it, as wide as the band a chip
 *     of its size keeps under an equal one;
 *  3. the pointer in that band picks the small one.
 * Restored: the placed tokens, the setting, the pause.
 */
import { stage } from "../lib/aim-stack-page.mjs";

/** Page side, after the aim pile's tools: `A.steps` (`[op, a, b]`), what the named steps saw. */
const PAGE = String.raw`
const unfold = await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs");
const geometry = await import("/modules/dnd5e-combat/scripts/core/table/stack-unfold.mjs");
const U = geometry.UNFOLD_DEFAULTS;
const now = () => { const u = unfold.unfoldedNow(); return u ? { names: u.names, picked: named(u.picked), slots: u.slots } : null; };
const moveTo = async p => { const at = client(p); view.dispatchEvent(mk("pointermove", at)); await pause(120); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(280); };
const out = { step: Math.max(U.step * canvas.grid.size, U.minStepPx / canvas.stage.scale.x), edge: U.edge * canvas.grid.size };
const was = game.settings.get("dnd5e-combat", "stackUnfold");
try {
  canvas.tokens.get(A.mage).control({ releaseOthers: true });
  for ( const [op, a, b] of A.steps ) {
    if ( op === "rest" ) { await hoverAt(A.point); await pause(350); }
    else if ( op === "move" ) await moveTo(a);
    else if ( op === "see" ) out[a] = { stack: now() };
    else if ( op === "away" ) { view.dispatchEvent(mk("pointermove", { x: 5, y: 5 })); await pause(900); }
    else if ( op === "set" ) { await game.settings.set("dnd5e-combat", a, b); await pause(200); }
  }
}
finally {
  if ( game.settings.get("dnd5e-combat", "stackUnfold") !== was ) await game.settings.set("dnd5e-combat", "stackUnfold", was);
}
return out;`;

export default {
  name: "the dynamic stack: under a larger chip, a smaller one keeps a band of its own, GM and player",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { tokens: [{ name: "Small", j: 1, ac: 15 }, { name: "Big", j: 1, side: 2, elevation: 10, ac: 13 }] });
    if ( !s ) return;
    const point = s.cell(0, 1);
    const on = [["set", "stackUnfold", true]];

    for ( const [who, run] of s.sides ) {
      const a = await run(PAGE, { point, steps: [...on, ["rest"], ["see", "open"], ["away"]] });
      const pile = a.open.stack;
      if ( !ctx.expect(!!pile && (pile.names.join() === "Small,Big"), `${who}: the pile unfolds, the small one at the bottom, the large one above (${JSON.stringify(pile?.names ?? null)})`) ) { await s.back(); continue; }
      const [low, top] = pile.slots;
      // What shows of the small chip's face under the large one, down its middle.
      const band = (low.y + (low.h / 2)) - (top.y + (top.h / 2));
      ctx.expect((top.w > low.w * 1.9) && ((low.y - top.y) > a.step + 1), `${who}: the large chip, twice as wide, is raised by more than a plain step (${Math.round(low.y - top.y)} px for a step of ${Math.round(a.step)})`);
      ctx.expect(band >= a.step - 1, `${who}: the small chip keeps under it the band an equal chip would leave it (${Math.round(band)} px of its face shown, a step is ${Math.round(a.step)})`);
      const inBand = { x: low.x, y: low.y + (low.h / 2) - (a.step / 2) };
      if ( !ctx.expect(inBand.y > top.y + (top.h / 2) + a.edge + 2, `the trial point is under the large chip and its edge (${Math.round(inBand.y)} > ${Math.round(top.y + (top.h / 2) + a.edge)})`) ) { await s.back(); continue; }

      const b = await run(PAGE, { point, steps: [...on, ["rest"], ["see", "rest"], ["move", inBand], ["see", "band"], ["away"]] });
      ctx.expect((b.rest.stack?.picked === "Big") && (b.band.stack?.picked === "Small"), `${who}: the pointer in that band picks the small one (at rest ${b.rest.stack?.picked}; in the band ${b.band.stack?.picked})`);
      await s.back();
    }
  }
};
