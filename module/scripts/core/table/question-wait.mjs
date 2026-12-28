/**
 * How long the client that asks another one a question waits for the answer. The window itself decides (its delay, or the player); this wait is
 * only a net for a client that no longer answers, so it must outlast everything that can happen over there. Pure.
 */

/** What follows the last click: the activity used, its dice (a reduction is read for 8 s at most). */
const SETTLE_MS = 10000;
/** An answer given this close to the end could no longer be carried out in time. */
const LATE_MS = 1000;

/**
 * Two windows in a row: the reaction, then one that depends on it (the weapon, a Counterspell against the reaction spell, asked of a third
 * client). Each may first wait behind the window already open there (`capMs`, core/table/window-line.mjs).
 * @param {{seconds: number, capMs: number}} delays  The window delay in force, and the longest wait in line.
 */
export const questionWaitMs = ({ seconds, capMs }) => 2 * (capMs + (seconds * 1000)) + SETTLE_MS;

/**
 * Has the asking side given up, or is it about to?
 * @param {{elapsed: number, timeout?: number|null}} wait  Milliseconds since the question came; the asking side's wait, none for a local question.
 */
export const tooLate = ({ elapsed, timeout=null }) => (timeout > 0) && (elapsed > (timeout - LATE_MS));
