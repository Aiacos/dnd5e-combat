/**
 * Core#523: melee attacks of Monster Manual creatures (`dnd-monster-manual`, and `actors24` of dnd5e, which shares its ids) whose
 * reach is missing from the compendium while the stat block prints more than 5 ft. dnd5e reads a missing reach as 5 ft: the monster
 * walked next to its target. Only the missing reaches that are wrong are here: a missing reach is most often really 5 ft.
 *
 * Keyed by creature ("actor id.item id"), never by identifier: "rend" and "bite" are shared by dozens of creatures. Value: feet.
 * Written only where the field is still empty (adapter/content/data-fixes.mjs).
 */
export const MONSTER_REACHES = Object.freeze({
  // Dragons
  "mmAdultBrassDrag.mmRend0000000000": 10,
  "mmAdultGreenDrag.mmRend0000000000": 10,
  "mmAdultSilverDra.mmRend0000000000": 10,
  "mmDracolich00000.KVgeVIHhqlrLNLD0": 10,
  "mmAncientBlackDr.mmRend0000000000": 15,
  "mmAncientGoldDra.mmRend0000000000": 15,   // dnd5e's own compendium only
  "mmAncientGreenDr.mmRend0000000000": 15,
  "mmDragonTurtle00.mmBite0000000000": 15,
  // Beasts, some of them Wild Shape forms
  "mmGiantConstrict.mmBite0000000000": 10,
  "mmGiantVenomousS.mmBite0000000000": 10,   // dnd5e's own compendium only
  "mmPlesiosaurus00.mmBite0000000000": 10,
  // Others
  "mmBugbearStalker.YFpjAATelvlz5oyb": 10,
  "mmGrickAncient00.mmBeak0000000000": 10,
  "mmGrickAncient00.mmSlam0000000000": 10,
  "mmGuardianNaga00.mmBite0000000000": 10,
  "mmPitFiend000000.mmBite0000000000": 10,
  "mmSpiritNaga0000.mmBite0000000000": 10,
  "mmUmberHulk00000.mmRend0000000000": 10,
  "mmYuantiMalison2.mmBite0000000000": 10
});
