/**
 * Condition waits for the scenario launcher (tools/scenario.mjs), opt-in: `DAS_SCENARIO_WAITS=fast`.
 *
 * The launcher waits a fixed time after its frame steps (scene shown, leftovers removed, restoration done). With
 * `DAS_SCENARIO_WAITS=fast`, each of those waits becomes "until the condition holds", with the old fixed value as its ceiling:
 * never longer than before, shorter when the client is ready sooner. Any other value (or none) keeps the fixed waits.
 * Pure: no Foundry, no connector (tests/launcher-waits.test.mjs).
 */

/** The wait mode the launcher runs with: "fast" (condition waits) or "fixed" (the historical sleeps, default). */
export function waitMode(env = process.env) {
  return String(env?.DAS_SCENARIO_WAITS ?? "").trim().toLowerCase() === "fast" ? "fast" : "fixed";
}

const realSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Polls `check` until it returns a truthy value or `ceilingMs` has passed. A check that throws counts as "not yet".
 * The ceiling is a ceiling: the total never goes past it (the last sleep is shortened).
 * @returns {Promise<{ met: boolean, waitedMs: number, value: any }>}
 */
export async function waitUntil(check, { ceilingMs, stepMs = 150, sleep = realSleep, now = Date.now } = {}) {
  const start = now();
  for ( ;; ) {
    let value = null;
    try { value = await check(); } catch { value = null; }
    const waited = now() - start;
    if ( value ) return { met: true, waitedMs: waited, value };
    if ( waited >= ceilingMs ) return { met: false, waitedMs: waited, value };
    await sleep(Math.max(1, Math.min(stepMs, ceilingMs - waited)));
  }
}

/**
 * Reads `read` until two consecutive readings are equal (compared as JSON), or `ceilingMs` has passed. A read that throws
 * restarts the comparison. Used after a scenario's restoration: the deletions it sent (auras, statuses) have landed once the
 * scene stops changing.
 * @returns {Promise<{ stable: boolean, waitedMs: number, reads: number }>}
 */
export async function waitStable(read, { ceilingMs, stepMs = 250, sleep = realSleep, now = Date.now } = {}) {
  const start = now();
  let previous;
  let has = false;
  let reads = 0;
  for ( ;; ) {
    let current, ok = true;
    try { current = JSON.stringify(await read()); } catch { ok = false; }
    reads++;
    const waited = now() - start;
    if ( ok && has && (current === previous) ) return { stable: true, waitedMs: waited, reads };
    if ( ok ) { previous = current; has = true; } else has = false;
    if ( waited >= ceilingMs ) return { stable: false, waitedMs: waited, reads };
    await sleep(Math.max(1, Math.min(stepMs, ceilingMs - waited)));
  }
}

/**
 * One frame wait of the launcher: in "fixed" mode, `sleep(fixedMs)` exactly as before; in "fast" mode, `condition` (a function
 * running `waitUntil` / `waitStable` with `fixedMs` as ceiling, or returning at once when there is nothing to wait for).
 * @returns {Promise<number>}  the milliseconds actually waited (fixed mode: fixedMs)
 */
export async function frameWait(mode, fixedMs, condition, { sleep = realSleep, now = Date.now } = {}) {
  if ( (mode !== "fast") || (typeof condition !== "function") ) { await sleep(fixedMs); return fixedMs; }
  const start = now();
  await condition(fixedMs);
  return now() - start;
}

/** In the GM client (run-script): the canvas shows scene `args.sceneId`, drawn, with every token and region placed. */
export const CANVAS_READY_SCRIPT = `
const s = canvas?.scene;
if ( !canvas?.ready || !s || (s.id !== args.sceneId) || canvas.loading ) return false;
if ( (canvas.tokens?.placeables?.length ?? 0) < s.tokens.size ) return false;
if ( (canvas.regions?.placeables?.length ?? 0) < (s.regions?.size ?? 0) ) return false;
await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
return true;
`;

/** In the GM client (run-script): a fingerprint of the viewed scene — tokens with their HP and effects, regions, templates. */
export const SCENE_FINGERPRINT_SCRIPT = `
const s = canvas?.scene;
if ( !s ) return null;
return {
  tokens: s.tokens.contents.map(t => [t.id, t.x, t.y, t.elevation, t.actor?.system?.attributes?.hp?.value ?? null,
    (t.actor?.effects?.contents ?? []).map(e => e.id + (e.disabled ? "-" : "+")).sort().join(",")]),
  regions: s.regions?.contents.map(r => r.id).sort() ?? [],
  templates: s.templates?.contents.map(t => t.id).sort() ?? [],
  combats: game.combats?.size ?? 0
};
`;
