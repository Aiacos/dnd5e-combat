/**
 * A legendary action given up before it is applied (journal §884): what the engine wrote on the creature when it was used — the turn it was
 * taken in, the attack it opens, the lock « not again until the start of its next turn », the action it spent — is put back. Pure.
 */

/** The counter given back by difference: another client may have written it since. */
export const SPENT_PATH = "system.resources.legact.spent";

/**
 * A use is given up while later ones of the same creature stand (a second action forced while the first was still being aimed): the marks
 * they wrote over its own are theirs and stay; what it had replaced is what they will put back, should they be given up too.
 * @param {{update: Object<string, *>, former: Object<string, *>}} entry     The use given up.
 * @param {{update: Object<string, *>, former: Object<string, *>}[]} later   The later uses, in order; their `former` is changed.
 * @returns {Object<string, *>}  What is still to undo of the use given up.
 */
export function handOver(entry, later) {
  return Object.fromEntries(Object.entries(entry.update).filter(([path]) => {
    if ( path === SPENT_PATH ) return true;   // given back by difference, whoever wrote since
    const next = later.find(use => path in use.update);
    if ( next ) next.former[path] = entry.former[path];
    return !next;
  }));
}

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
