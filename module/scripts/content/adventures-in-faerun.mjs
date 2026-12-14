/**
 * Forgotten Realms: Adventures in Faerûn, official premium module `dnd-adventures-faerun` 1.2.1: a value of one of its items that
 * differs from the book, corrected by identifier (`dataFixes`, core/content/data-fixes.mjs). Values only; the fix names the value it
 * expects to find (`from`), so an item edited by hand is left as it is.
 */
import { untypedBase } from "./monsters.mjs";

export const ADVENTURES_IN_FAERUN = Object.freeze({
  // An artifact whose properties and spells all work "while attuned": it requires attunement.
  "orb-of-damara": { dataFixes: [{ path: "system.attunement", from: "", value: "required" }] },
  // #355: the Hill Giant's Tree Club, whose 3d8 has no damage type in this module's copy (the Monster Manual's own copy has one):
  // Bludgeoning (Monster Manual 2025, p. 168). The module's Cultist and Frost Giant are fixed with the Monster Manual's
  // (same identifiers: content/monsters.mjs).
  "tree-club": { dataFixes: [untypedBase("bludgeoning")] }
});
