/**
 * TRIAL, off by default: `DAS_PAUSE_FACTOR=0.5` shortens the fixed pauses a scenario makes on the Node side, while it plays.
 *
 * Every scenario file has its own `pause` (890 of them, all `new Promise(resolve => setTimeout(resolve, ms))`): there is no shared one to
 * change. `setTimeout` is therefore wrapped, and only a timer that is such a pause is shortened: its callback is the promise's own resolve.
 *  - Under 800 ms: polling steps, left alone. Over 4 s: ceilings of a `Promise.race` and long proofs of absence, left alone.
 *  - The pauses inside a page script (`run-script`, the player's client) run in the browser: not reached.
 *  - NOT SAFE for a check that something does not happen: a shortened wait makes it pass for nothing, and no replay catches a pass.
 */
export const RANGE = { min: 800, max: 4000 };

/** The factor asked for: 1 when the variable is absent; anything outside ]0, 1] is an error, never ignored. */
export function pauseFactor(raw) {
  if ( (raw === undefined) || (raw === "") ) return 1;
  const factor = Number(raw);
  if ( !(factor > 0) || (factor > 1) ) throw new Error(`DAS_PAUSE_FACTOR=${raw}: a number above 0, 1 at most, is expected`);
  return factor;
}

const isResolve = callback => /^function \(\) \{ \[native code\] \}$/.test(Function.prototype.toString.call(callback));

/** Runs `play` with the fixed pauses multiplied by `factor`; the timer is put back whatever happens. Returns what `play` returns. */
export async function withPauseFactor(factor, play, host = globalThis) {
  if ( factor === 1 ) return play();
  const real = host.setTimeout;
  host.setTimeout = (callback, ms, ...args) => real(callback,
    (isResolve(callback) && (ms >= RANGE.min) && (ms <= RANGE.max)) ? Math.round(ms * factor) : ms, ...args);
  try { return await play(); }
  finally { host.setTimeout = real; }
}
