import { moveWrites } from "../../adapter/summons/pilot.mjs";
import { sleep } from "../shared.mjs";

/**
 * What the engine writes on a summoned token as it is created (its end time, its concentration, the piloted object's marks): several
 * listeners of `createToken`, none waiting for the others. A removal decided at that same moment (an object placed out of its spell's
 * range) waits for them: a write that reaches a token already gone is an error of the server ("undefined id").
 */

const arrivals = new WeakMap();

/** Wraps a `createToken` listener that writes on the token: its work is noted until it ends. */
export const arriving = handler => tokenDoc => {
  const job = handler(tokenDoc);
  if ( typeof job?.then === "function" ) arrivals.set(tokenDoc, [...(arrivals.get(tokenDoc) ?? []), job]);
  return job;
};

/** Once every wrapped listener called for this token's creation has ended, failed or not. */
export async function arrived(tokenDoc) {
  await null;   // the listeners registered after the caller are called in this same turn of the event loop
  await Promise.allSettled(arrivals.get(tokenDoc) ?? []);
  arrivals.delete(tokenDoc);
}

/** The longest wait for each thing dnd5e writes on a token that has just moved (its mark, then Falling): a write that never ends holds nothing. */
const MOVE_WAIT_MS = 1000;

/** Once dnd5e has written on this token what a move asks for: it does so while `moveToken` is called, waiting for nobody. */
export async function moveWritten(tokenDoc) {
  let waited = 0;
  do {
    await sleep(50);
    waited += 50;
  } while ( !moveWrites(tokenDoc).marked && (waited < MOVE_WAIT_MS) );
  await Promise.race([moveWrites(tokenDoc).falling, sleep(MOVE_WAIT_MS)]);
}
