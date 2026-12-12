/**
 * Swallowed errors, kept quiet (structure audit of 2026-12-07, §4.1). An error the engine catches and gets past — a flag not written,
 * a document not found, an activity that failed — used to vanish. `.catch(logQuiet)` keeps it in a small log on this client: nothing
 * in the console, no badge, no notice (the game looks exactly the same), but the debugger lists it (`api.debug.quiet()`) and the bug
 * report carries it in its « swallowed errors » section (runtime/support/debug.mjs).
 *
 * Why a file at the root of `scripts/`, beside constants.mjs, and not in a layer: adapter/ needs it and cannot import runtime/; it is
 * neither a rule (core/) nor dnd5e knowledge (adapter/). runtime/shared.mjs re-exports it, so runtime/ and ui/ take it from there with
 * `log` and `loc`; adapter/ imports this file. core/ never swallows an error (a pure rule has nothing to get past), so it does not use it.
 *
 * An error that is expected and of no interest (a document already deleted by another client, a message to a player who left) keeps
 * an explicit silent catch, commented `silent: <why>` on its line (`tests/swallowed.test.mjs`).
 */

import { MODULE_ID } from "./constants.mjs";
import { createErrorLog, formatArgs } from "./core/support/debug.mjs";

/** Groups kept (one per signature: the same failure repeated counts up, it does not push the others out). */
export const QUIET_LIMIT = 50;

const swallowed = createErrorLog({ limit: QUIET_LIMIT });

/**
 * Record a swallowed error on this client, silently. For `.catch(logQuiet)`, or `catch(err) { logQuiet(err); … }`.
 * Never throws, writes nothing to the console.
 * @param {unknown} err
 * @returns {null}  what the old `.catch(() => null)` resolved to
 */
export function logQuiet(err) {
  try {
    swallowed.add({ kind: "quiet", message: formatArgs([err]), stack: (typeof err?.stack === "string") ? err.stack : "", module: MODULE_ID });
  }
  catch { /* silent: the quiet log never breaks the code that called it */ }
  return null;
}

/**
 * A `.catch` handler that records the error like `logQuiet` and resolves to `fallback` (`false`, `[]`, `""`…).
 * @template T
 * @param {T} fallback
 * @returns {(err: unknown) => T}
 */
export const quietOr = fallback => err => {
  logQuiet(err);
  return fallback;
};

/** The swallowed errors of this client, grouped by signature, the most recent first. */
export const quietErrors = () => swallowed.list();

/** The number of swallowed errors recorded on this client (repeats included). */
export const quietTotal = () => swallowed.total();

/** Forget the swallowed errors of this client. */
export const clearQuiet = () => swallowed.clear();
