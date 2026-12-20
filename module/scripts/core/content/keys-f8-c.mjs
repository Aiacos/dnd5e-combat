/**
 * Heroes of Faerun F8, lot C: validation of the content keys this lot adds (and the form of `fortitude`). Pure. The keys, as documented
 * in the content.mjs header before the lot moved them here:
 *  - tempHpBonus?: number                      F8 C: every gain of Temporary Hit Points of the bearer is raised by this much (Boon of
 *    Bountiful Health; runtime/characters/boons.mjs, core/health/bountiful-health.mjs)
 *  - hitDiceMaximum?: true                     F8 C: a Hit Die the bearer spends to regain Hit Points is rolled at its maximum (same boon)
 *  - fleeNow?: true                            F8 C: on a failed save of the item's activity, the creature spends the turn it has just started moving away from
 *    the user (Dash, Action and Bonus Action; Boon of Terror; runtime/characters/terror.mjs)
 *  - effectNoVerbal?: { item, effect }         F8 C: a creature carrying the effect `effect` of the item `item` (identifier) that the bearer cast can't
 *    cast a spell with a Verbal component (Boon of Revelry, Make Them Sing; adapter/spells/no-verbal.mjs)
 *  - spellSaveDisadvantageTypes?: string[]     F8 C: creatures have Disadvantage on the save against the bearer's spell that deals damage of one of
 *    these types (Storm's Fury: lightning, thunder); a type chosen after the save does not count
 *  - fortitude?: true | { breakers: [damage types] }  these types skip the save instead of radiant (Domestic Wonder: lightning;
 *    core/monsters/fortitude.mjs)
 */
import { validateFortitude } from "../monsters/fortitude.mjs";
import { validateFleeNow } from "../spells/terror.mjs";
import { validateEffectNoVerbal } from "../spells/no-verbal.mjs";
import { validateBountiful, validateDisadvantageTypes } from "../health/bountiful-health.mjs";

/** @returns {string[]} The errors of the lot's keys found in the entry. */
export function f8CKeyErrors(entry, at) {
  const errors = [];
  if ( "fortitude" in entry ) errors.push(...validateFortitude(entry.fortitude, at));
  errors.push(...validateBountiful(entry, at), ...validateDisadvantageTypes(entry, at), ...validateEffectNoVerbal(entry, at), ...validateFleeNow(entry, at));
  return errors;
}
