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
