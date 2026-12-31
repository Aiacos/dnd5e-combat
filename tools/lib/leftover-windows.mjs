/**
 * The runner's safety net for windows (tools/scenario.mjs, between two scenarios). A window a scenario leaves open is not harmless:
 * an engine question times out into its default DURING a later scenario (2026-12-31: Command's "Which order?" gave "Approach" to the
 * Guerrier, who walked away before the Rogue's Sneak Attack). It is closed here, what closing triggers is waited for, and the caller
 * restores the world AFTERWARDS — closing alone still applies the default (runtime/spells/orders.mjs: the first order).
 * The line printed for them is read by the test bench (banc-de-test/lib/runner-lines.mjs, `LEFT_OPEN`): keep its beginning.
 */

/**
 * @param {object} p
 * @param {Set<string>} p.known      The ids of the windows open before the scenario: left alone.
 * @param {() => Promise<{id: string, title?: string|null}[]>} p.list  The GM's open windows.
 * @param {(id: string) => Promise<unknown>} p.close
 * @param {(ms: number) => Promise<unknown>} p.sleep
 * @param {(line: string) => void} p.log
 * @param {boolean} [p.keep]         Report only (an interactive or diagnostic scenario may leave a window for the GM to read).
 * @param {number} [p.rounds]        Listings at most.
 * @param {number} [p.quiet]         Empty listings in a row, after a close, that end the wait.
 * @param {number} [p.settleMs]      The wait after a listing: what closing triggers (effect, next queued window) arrives.
 * @returns {Promise<{left: string[], remaining: string[]}>}  Titles of the windows the scenario left, and of those still open.
 */
export async function closeLeftoverWindows({ known, list, close, sleep, log, keep=false, rounds=10, quiet=2, settleMs=1500 }) {
  const fresh = async () => (await list()).filter(w => !known.has(w.id));
  const name = w => w.title ?? w.id;
  const seen = new Map();
  let open = await fresh();
  if ( keep ) {
    const left = open.map(name);
    if ( left.length ) log(`    ⚠ window(s) left open by the scenario: ${left.join(", ")}`);
    return { left, remaining: left };
  }
  for ( let round = 0, calm = 0; open.length || (seen.size && (calm < quiet)); round++ ) {
    if ( round >= rounds ) break;
    calm = open.length ? 0 : calm + 1;
    for ( const w of open ) {
      seen.set(w.id, name(w));
      await close(w.id).catch(err => log(`    ! window « ${name(w)} » not closed: ${err.message}`));
    }
    await sleep(settleMs);
    open = await fresh();
  }
  const left = [...seen.values()];
  const remaining = open.map(name);
  if ( left.length ) log(`    ⚠ window(s) left open by the scenario: ${left.join(", ")} — closed before the restore`);
  if ( remaining.length ) log(`    ! window(s) still open after closing: ${remaining.join(", ")}`);
  return { left, remaining };
}
