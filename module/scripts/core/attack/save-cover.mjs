/**
 * Cover and Dexterity saving throws (issue #183) — SRD 5.2, "Cover": "Half Cover (+2 bonus to AC and Dexterity saving
 * throws), Three-Quarters Cover (+5 bonus to AC and Dexterity saving throws)". Pure functions.
 * Scope: a saving throw that targets its target, without an area — Cover is then judged from the author, as for an attack. An
 * area would be judged from its point of origin: left to the GM. `saveIgnoresCover`: "the target gets no benefit from Half Cover or
 * Three-Quarters Cover for this saving throw" (Sacred Flame).
 */

/** Does this saving throw receive the Cover bonus? */
export function dexSaveTakesCover({ ability, area=false, ignores=false }) {
  return (ability === "dex") && !area && !ignores;
}

/**
 * The bonus that cover gives to the save: 2, 5, or 0 (no cover; Total Cover has no bonus — the target is not targeted).
 * §624: a cover condition's bonus is already in the creature's Dexterity save (dnd5e adds it, `inAc`): nothing more from the
 * engine.
 */
export function coverSaveBonus(cover, inSave=cover?.inAc) {
  if ( !Number.isFinite(cover?.bonus) ) return 0;
  return Math.max(0, cover.bonus - (Number(inSave) || 0));
}
