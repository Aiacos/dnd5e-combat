/**
 * A diagnostic repair never makes a sheet lose anything (issue #456 follow-up, study of 2026-12-16): the pure rules of the repairs that
 * would replace or rebuild an item. Pure: no Foundry dependency.
 *
 * Rebuilding an item means deleting it, then creating it again under the same id. dnd5e 6.1.2 then (dnd5e.mjs):
 *  - removes it from the sheet's favourites (`Actor5e#_onDeleteDescendantDocuments` → `_clearFavorites`, 46954-46993): put back;
 *  - ends the concentration that comes from it (`Item5e#_onDelete` → `endConcentration`, 36781-36787): not rebuilt;
 *  - deletes the spells its "cast" activities cached, recreated later under other ids (`onDeleteActivities`, 30234-30240): not rebuilt;
 *  - leaves a container's contents where they are (no `deleteContents`, 31760-31767): same id, so they are back inside.
 */

/**
 * The 16-character ids a content entry cites that the official item has and this item lacks: DAS automation looks for them and does
 * not find them on this item. Without an official item, the cited ids shaped like a Foundry id (at least one digit).
 * @param {object|null} entry               The item's content entry (`contentOf(item).entry`).
 * @param {Set<string>} own                 Activity and effect ids of the item.
 * @param {Set<string>|null} reference      Activity and effect ids of the official item, or null.
 * @returns {string[]}
 */
export function missingCitedIds(entry, own, reference) {
  if ( !entry ) return [];
  const cited = new Set(JSON.stringify(entry).match(/[A-Za-z0-9]{16}/g) ?? []);
  return [...cited].filter(id => (reference ? reference.has(id) : /\d/.test(id)) && !own.has(id));
}

/**
 * What `clean-midi` does with an item that needs work: `replace` only when the GM ticked the option; `offer` when the item has an
 * official version it could be replaced by (cleaned in place, the preview names the option); `clean` otherwise.
 * @param {{official: boolean, custom: boolean, byHand: boolean, replace: boolean}} facts
 * @returns {"replace"|"offer"|"clean"}
 */
export function midiItemAction({ official, custom, byHand, replace }) {
  if ( !official || custom || byHand ) return "clean";
  return replace ? "replace" : "offer";
}

/**
 * The item rebuilt with the effects it lacks: its own source data, every field kept (id, name, description, magical bonus, equipped,
 * attuned, identified, uses, flags, container, folder, ownership, sort), plus the reference's effects whose id it does not have.
 * @param {object} source     The item's source data (`item.toObject()`).
 * @param {object[]} effects  The reference's effects, as source data.
 * @returns {object}
 */
export function rebuiltWithEffects(source, effects) {
  const data = structuredClone(source);
  const have = new Set((data.effects ?? []).map(e => e._id));
  data.effects = [...(data.effects ?? []), ...structuredClone(effects ?? []).filter(e => !have.has(e._id))];
  return data;
}

/**
 * Why rebuilding this item would lose something dnd5e does not give back: `concentration` (a concentration it holds would end),
 * `castSpells` (the spells its "cast" activities cached would come back under other ids).
 * @param {{concentration?: boolean, castSpells?: number}} facts
 * @returns {string[]}  Empty when the item may be rebuilt.
 */
export function rebuildBlockers({ concentration=false, castSpells=0 }={}) {
  return [concentration && "concentration", (castSpells > 0) && "castSpells"].filter(Boolean);
}

/** The sheet's favourites that point to this item itself (`.Item.<id>`, the entries dnd5e clears when it is deleted). */
export const favoritesOf = (favorites, itemId) => (favorites ?? []).filter(f => f?.id === `.Item.${itemId}`);

/**
 * The sheet's favourites with these entries back, or null when none is missing. Each entry keeps its `sort`.
 * @param {object[]} current  The favourites now.
 * @param {object[]} kept     The entries to put back.
 * @returns {object[]|null}
 */
export function withFavorites(current, kept) {
  const now = new Set((current ?? []).map(f => f?.id));
  const missing = (kept ?? []).filter(f => !now.has(f.id));
  return missing.length ? [...(current ?? []), ...structuredClone(missing)] : null;
}
