/**
 * Forgotten Realms: Adventures in Faerûn, official premium module `dnd-adventures-faerun` 1.2.1: a value of one of its items that
 * differs from the book, corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Values only; the fix names the value it
 * expects to find (`from`), so an item edited by hand is left as it is.
 */

export const ADVENTURES_IN_FAERUN = Object.freeze({
  // An artifact whose properties and spells all work "while attuned": it requires attunement.
  "orb-of-damara": { dataFixes: [{ path: "system.attunement", from: "", value: "required" }] }
});
