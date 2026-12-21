/**
 * `regainOnShortRest`: the uses of some items come back at a Short Rest, where the data only returns them at a Long Rest (Font of
 * Inspiration: Bardic Inspiration; Improved Warding Flare: Warding Flare). Each entry is an item identifier (every spent use comes
 * back) or `{ item, uses }` (that many come back, no more than were spent). Pure.
 */

/**
 * Validation of `regainOnShortRest`: a non-empty list of identifiers or `{ item: identifier, uses: positive integer }`.
 * @param {*} value
 * @param {string} at  The prefix of the error messages.
 * @returns {string[]}
 */
export function validateRegainOnShortRest(value, at) {
  const entry = e => ((typeof e === "string") && !!e)
    || ((e !== null) && (typeof e === "object") && !Array.isArray(e) && (typeof e.item === "string") && !!e.item
      && Number.isInteger(e.uses) && (e.uses > 0) && Object.keys(e).every(k => ["item", "uses"].includes(k)));
  return (Array.isArray(value) && value.length && value.every(entry)) ? []
    : [`${at}regainOnShortRest: list of item identifiers, or { item: identifier, uses: positive integer } (that many uses come back)`];
}

/**
 * What a Short Rest returns, by item identifier: `Infinity` for every spent use, else the number of uses. An identifier named twice
 * (two items of the character) returns the most.
 * @param {Array<string|{item: string, uses: number}>[]} lists  The `regainOnShortRest` of each of the character's items.
 * @returns {Map<string, number>}
 */
export function shortRestRegains(lists) {
  const out = new Map();
  for ( const entry of (lists ?? []).flat() ) {
    const id = (typeof entry === "string") ? entry : entry?.item;
    if ( !id ) continue;
    const uses = (typeof entry === "string") ? Infinity : Number(entry.uses);
    out.set(id, Math.max(out.get(id) ?? 0, uses));
  }
  return out;
}

/**
 * The `uses.spent` of an item after a Short Rest.
 * @param {number} spent    Uses spent now.
 * @param {number} regain   What the rest returns (`Infinity`: all).
 * @returns {number}
 */
export function spentAfterShortRest(spent, regain) {
  const now = Math.max(0, Number(spent) || 0);
  return Number.isFinite(regain) ? Math.max(0, now - regain) : 0;
}
