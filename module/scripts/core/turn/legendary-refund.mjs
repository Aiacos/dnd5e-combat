/**
 * A legendary action given up before it is applied (journal §884): what the engine wrote on the creature when it was used — the turn it was
 * taken in, the attack it opens, the lock « not again until the start of its next turn », the action it spent — is put back. Pure.
 */

/** The counter given back by difference: another client may have written it since. */
export const SPENT_PATH = "system.resources.legact.spent";

/**
 * What to write to undo `update`, itself written over `former`.
 * @param {Object<string, *>} update                 What was written, by path.
 * @param {Object<string, *>} former                 What was there before, by path (undefined: nothing).
 * @param {(path: string) => *} now                  What is there at this moment.
 * @returns {{set: Object<string, *>, remove: string[]}}
 */
export function legendaryUndo(update, former, now) {
  const set = {}, remove = [];
  for ( const [path, written] of Object.entries(update) ) {
    if ( path === SPENT_PATH ) set[path] = Math.max(0, (Number(now(path)) || 0) - (written - (Number(former[path]) || 0)));
    else if ( former[path] === undefined ) remove.push(path);
    else set[path] = former[path];
  }
  return { set, remove };
}
