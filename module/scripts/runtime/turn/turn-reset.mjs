/**
 * The budget a turn gives back is a write on the combatant whose turn begins. Foundry has such a write carry the turn of the moment it is
 * sent, and puts it back on every client when it returns (`Combatant._preUpdateOperation`, `Combat##onModifyCombatants`): a turn passed
 * over at once (piloted object, defeated NPC) would come back after the next one had begun. What passes a turn waits for that write.
 *
 * It also waits for the combatants this client is deleting: a turn is written as a number, and a deletion that reaches the server first
 * shifts the order under it. Known limit: a deletion another client sent is not seen until it is back.
 */
import { route } from "../router.mjs";

/** A deletion that is not back by then was refused, or failed. */
const DEPARTURE_MS = 1000;

const leaving = new Map();

let written = Promise.resolve();

/** Wraps the `combatTurnChange` listener that writes the budget: its work is noted until it ends. */
export const resetting = handler => (...args) => {
  const job = handler(...args);
  written = Promise.allSettled([job]);
  return job;
};

/** Once the budget of the turn that has just begun is written, or has failed to be, and the combatants being deleted here are gone. */
export async function budgetWritten() {
  await null;   // the listeners registered after the caller are called in this same turn of the event loop
  await written;
  await Promise.all([...leaving.values()].map(l => l.gone));
}

function departs(combatant) {
  let end;
  const gone = new Promise(resolve => { end = resolve; });
  const timer = setTimeout(() => returned(combatant), DEPARTURE_MS);
  leaving.set(combatant.uuid, { gone, end: () => { clearTimeout(timer); end(); } });
}

function returned(combatant) {
  leaving.get(combatant.uuid)?.end();
  leaving.delete(combatant.uuid);
}

/** Notes the combatants this client is deleting, until they are gone. */
export function registerDepartures() {
  route("preDeleteCombatant", departs, { label: "combatant being deleted: not noted" });
  route("deleteCombatant", returned, { label: "combatant deleted: still waited for" });
}
