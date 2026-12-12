/**
 * The world's list of items that never go through DAS: dnd5e identifiers ("fireball", "sneak-attack"…). An item read under a listed
 * identifier is always used by dnd5e alone, and the engine reads no rule for it (adapter/content/vanilla-list.mjs, adapter/content/content.mjs).
 * Pure: the shape of the stored list and what an addition or a removal makes of it.
 */

/** An identifier as dnd5e writes them: lower-case words joined by dashes. */
const IDENTIFIER = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** Whether a value can be stored in the list. */
export const isListableIdentifier = id => (typeof id === "string") && (id.length <= 100) && IDENTIFIER.test(id);

/**
 * The list as it is stored: valid identifiers, each once, sorted. Anything else (an old shape, a hand-edited value) is dropped.
 * @param {unknown} stored
 * @returns {string[]}
 */
export function normalizeList(stored) {
  if ( !Array.isArray(stored) ) return [];
  return [...new Set(stored.filter(isListableIdentifier))].sort();
}

/**
 * The list after an addition.
 * @param {string[]} list                       The current list.
 * @param {string[]} ids                        Identifiers to add.
 * @param {(id: string) => boolean} [reserved]  Identifiers that cannot be listed (the engine's own actions).
 * @returns {{list: string[], added: string[], refused: Array<{id: unknown, reason: "invalid"|"reserved"}>}}
 *   `added`: the ones that were not there yet.
 */
export function addToList(list, ids, reserved=() => false) {
  const current = normalizeList(list);
  const added = [];
  const refused = [];
  for ( const id of [ids].flat() ) {
    if ( !isListableIdentifier(id) ) refused.push({ id, reason: "invalid" });
    else if ( reserved(id) ) refused.push({ id, reason: "reserved" });
    else if ( !current.includes(id) && !added.includes(id) ) added.push(id);
  }
  return { list: normalizeList([...current, ...added]), added, refused };
}

/**
 * The list after a removal.
 * @returns {{list: string[], removed: string[]}}  `removed`: the ones that were there.
 */
export function removeFromList(list, ids) {
  const current = normalizeList(list);
  const gone = new Set([ids].flat().filter(id => current.includes(id)));
  return { list: current.filter(id => !gone.has(id)), removed: [...gone].sort() };
}
