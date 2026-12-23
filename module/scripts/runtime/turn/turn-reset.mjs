/**
 * The budget a turn gives back is a write on the combatant whose turn begins. Foundry has such a write carry the turn of the moment it is
 * sent, and puts it back on every client when it returns (`Combatant._preUpdateOperation`, `Combat##onModifyCombatants`): a turn passed
 * over at once (piloted object, defeated NPC) would come back after the next one had begun. What passes a turn waits for that write.
 *
 * It also waits for the combatants this client is deleting: a turn is written as a number, and a deletion that reaches the server first
 * shifts the order under it. A token's deletion counts from its own sending: the core sends its combatant's only once the token is gone
 * (`Combat._onDeleteTokens`), carrying the turn of that moment. Known limit: a deletion another client sent is not seen until it is back.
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
  await Promise.all([...leaving.values()].map(l => l.promise));
}

/** Sent again (its token first, then itself; or twice): the delay starts again, whoever waits keeps the first promise. */
function departs(combatant) {
  const departure = leaving.get(combatant.uuid) ?? Promise.withResolvers();
  clearTimeout(departure.timer);
  departure.timer = setTimeout(() => returned(combatant), DEPARTURE_MS);
  leaving.set(combatant.uuid, departure);
}

/** A token deleted for good takes its combatants with it; one that goes to another scene keeps them. */
function tokenDeparts(token, { replacements }={}) {
  if ( replacements?.[token.id] ) return;
  const sceneId = token.parent?.id;
  for ( const combat of game.combats ?? [] ) {
    if ( combat.scene && (combat.scene.id !== sceneId) ) continue;
    for ( const c of combat.combatants ) if ( (c.sceneId === sceneId) && (c.tokenId === token.id) ) departs(c);
  }
}

function returned(combatant) {
  const departure = leaving.get(combatant.uuid);
  clearTimeout(departure?.timer);
  departure?.resolve();
  leaving.delete(combatant.uuid);
}

/** Notes the combatants this client is deleting, until they are gone. */
export function registerDepartures() {
  route("preDeleteToken", tokenDeparts, { label: "token being deleted: its combatant not noted" });
  route("preDeleteCombatant", departs, { label: "combatant being deleted: not noted" });
  route("deleteCombatant", returned, { label: "combatant deleted: still waited for" });
}
