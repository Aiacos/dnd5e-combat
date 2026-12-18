/**
 * Helpers of the Heroes of Faerun F4 scenarios (`tools/scenarios/faerun-f4-*.mjs`): knowing that an offer has been settled, instead of
 * guessing it with a delay.
 */
import { pause } from "./faerun-f3.mjs";

/** The engine lines the offers write: what a flush must have removed, so that no earlier use is read as the next one. */
const OFFER_LINES = /offer\(s\) asked|not offered after|nothing offered/;

/**
 * Empties the GM console's log buffer: what `offersSettled` reads afterwards belongs to the use about to be made. A flush that fails, or that
 * leaves an offer line of an earlier use, fails the step (an absence check would pass on the previous use's line).
 */
export async function flushLog(ctx) {
  await ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
  const left = (await ctx.engineLog()).filter(l => OFFER_LINES.test(l));
  ctx.expect(left.length === 0, `log flushed before the use (${left.length} offer line(s) of an earlier use left: ${left.slice(0, 2).join(" | ").slice(0, 200)})`);
}

/**
 * Waits for the engine's line `after <item>: N offer(s) asked` (runtime/items/after-item.mjs: written once every offer of that use is settled,
 * the window answered or closed), for an item whose name matches `used`. Rends N, or null when the line did not come in time.
 * Call `flushLog` before the use.
 */
export async function offersSettled(ctx, used, { ms=40000 }={}) {
  for ( const stop = Date.now() + ms; Date.now() < stop; await pause(500) ) {
    const lines = await ctx.engineLog();
    for ( const line of lines ) {
      const m = line.match(/after (.+?): (\d+) offer\(s\) asked/);
      if ( m && used.test(m[1]) ) return Number(m[2]);
    }
  }
  return null;
}

/** The reason lines of an offer that was not made (`not offered after …`, `nothing offered …`), for the report of a failed step. */
export async function whyNot(ctx) {
  return (await ctx.engineLog()).filter(l => /not offered after|nothing offered/.test(l)).slice(-3);
}

/** Every `N` of the lines `after <item>: N offer(s) asked` for an item whose name matches `used`, in order (to prove an offer was made exactly once). */
export async function settledLines(ctx, used) {
  const counts = [];
  for ( const line of await ctx.engineLog() ) {
    const m = line.match(/after (.+?): (\d+) offer\(s\) asked/);
    if ( m && used.test(m[1]) ) counts.push(Number(m[2]));
  }
  return counts;
}
