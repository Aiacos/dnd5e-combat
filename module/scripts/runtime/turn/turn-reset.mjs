/**
 * The budget a turn gives back is a write on the combatant whose turn begins. Foundry has such a write carry the turn of the moment it is
 * sent, and puts it back on every client when it returns (`Combatant._preUpdateOperation`, `Combat##onModifyCombatants`): a turn passed
 * over at once (piloted object, defeated NPC) would come back after the next one had begun. What passes a turn waits for that write.
 */

let written = Promise.resolve();

/** Wraps the `combatTurnChange` listener that writes the budget: its work is noted until it ends. */
export const resetting = handler => (...args) => {
  const job = handler(...args);
  written = Promise.allSettled([job]);
  return job;
};

/** Once the budget of the turn that has just begun is written, or has failed to be. */
export async function budgetWritten() {
  await null;   // the listeners registered after the caller are called in this same turn of the event loop
  await written;
}
