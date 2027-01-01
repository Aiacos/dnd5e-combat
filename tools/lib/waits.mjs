/**
 * Waits on a condition for the bench scenarios and their runner (tools/scenario.mjs), instead of fixed pauses: `ctx.until` (an exact state)
 * and `ctx.quiet` (nothing is being written any more). Bounded, and a wait that runs out names what it waited for.
 * First written on 2026-12-03 as an option of the runner (`DAS_SCENARIO_WAITS=fast`), the only behaviour since 2026-12-31.
 * `waitUntil` and `unmet` are pure (tests/launcher-waits.test.mjs); the scripts run in the GM client.
 */

const realSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Polls `check` until it returns a truthy value or `ceilingMs` has passed. A check that throws counts as "not yet" (the last error is kept).
 * The ceiling is a ceiling: the total never goes past it (the last sleep is shortened).
 * @returns {Promise<{ met: boolean, waitedMs: number, value: any, error: Error|null }>}
 */
export async function waitUntil(check, { ceilingMs, stepMs = 150, sleep = realSleep, now = Date.now } = {}) {
  const start = now();
  let error = null;
  for ( ;; ) {
    let value = null;
    try { value = await check(); error = null; } catch(err) { value = null; error = err; }
    const waited = now() - start;
    if ( value ) return { met: true, waitedMs: waited, value, error: null };
    if ( waited >= ceilingMs ) return { met: false, waitedMs: waited, value, error };
    await sleep(Math.max(1, Math.min(stepMs, ceilingMs - waited)));
  }
}

/** The text of a wait that ran out: what was awaited, for how long, and the last error of its check. */
export function unmet(what, { waitedMs, error }) {
  return `waited ${(waitedMs / 1000).toFixed(1)} s in vain for: ${what}${error ? ` (last error: ${error.message})` : ""}`;
}

/** In the GM client (run-script): the canvas shows scene `args.sceneId`, drawn, with every token and region of the level
 * shown placed (the core draws no object of the other levels: Restored Keep never has all its regions on the canvas). */
export const CANVAS_READY_SCRIPT = `
const s = canvas?.scene;
if ( !canvas?.ready || !s || (s.id !== args.sceneId) || canvas.loading ) return false;
if ( (canvas.tokens?.placeables?.length ?? 0) < s.tokens.filter(t => t.viewed).length ) return false;
if ( (canvas.regions?.placeables?.length ?? 0) < (s.regions?.filter(r => r.viewed).length ?? 0) ) return false;
await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
return true;
`;

/** In the GM client (run-script): the tokens `args.ids` are drawn on the canvas. */
export const TOKENS_DRAWN_SCRIPT = `return args.ids.every(id => { const t = canvas?.tokens?.get(id); return !!t && !t.destroyed && !!t.mesh; });`;

/**
 * In the GM client (run-script): waits until nothing is being written any more, `args.maxMs` at most. Returns `{ quiet, last }` (`last`: what
 * was still going on). A watcher, put in the page on first use, notes the time of every document written.
 *  - `args.quietMs` without a write: longer than the engine's grouping delays (0.2 s auras and armor, 0.25 s stealth, 0.3 s grapples) and
 *    its short waits (0.4 s after 0 Hit Points, 0.6 s weapon feeding);
 *  - `args.moveMs` since the last token movement: the area rules look at a moved token one second later (runtime/areas/areas.mjs,
 *    carried.mjs);
 *  - no resolution under way: one that is neither done, missed nor undone and was written less than 4 s ago (the engine waits for an
 *    animation, 3.5 s at most, before it applies). Older, it waits for a click: nothing more will be written by itself.
 */
export const QUIET_SCRIPT = `
const w = globalThis.dasScenarioWatch ??= (() => {
  const now = performance.now(), watch = { change: now, move: now, what: "watch started", open: new Map() };
  for ( const doc of ["Token", "Actor", "ActorDelta", "Item", "ActiveEffect", "Region", "RegionBehavior", "Tile", "Combat", "Combatant", "ChatMessage"] ) {
    for ( const op of ["create", "update", "delete"] ) Hooks.on(op + doc, d => {
      watch.change = performance.now();
      watch.what = op + doc + " " + (d?.name ?? d?.id ?? "");
      if ( doc !== "ChatMessage" ) return;
      const step = d.flags?.["dnd5e-combat"]?.resolution?.step;
      if ( (op === "delete") || !step || ["done", "missed", "undone"].includes(step) ) watch.open.delete(d.id);
      else watch.open.set(d.id, { step, at: watch.change });
    });
  }
  Hooks.on("moveToken", t => { watch.move = watch.change = performance.now(); watch.what = "moveToken " + (t?.name ?? ""); });
  Hooks.on("canvasReady", () => { watch.change = performance.now(); watch.what = "canvasReady"; });
  return watch;
})();
const until = performance.now() + args.maxMs;
for ( ;; ) {
  const now = performance.now();
  const open = [...w.open.values()].filter(o => now - o.at < 4000);
  const left = Math.max(w.change + args.quietMs - now, w.move + args.moveMs - now, open.length ? 100 : 0);
  if ( left <= 0 ) return { quiet: true };
  if ( now >= until ) return { quiet: false, last: open.length ? "resolution at step " + open[0].step : w.what };
  await new Promise(r => setTimeout(r, Math.min(left, 250)));
}
`;
export const QUIET = { quietMs: 700, moveMs: 1200, maxMs: 8000 };
