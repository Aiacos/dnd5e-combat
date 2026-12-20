/**
 * Heroes of Faerun lot F8-A (subclass features): the schema notes and the validation of the content keys that lot added. Pure.
 *
 *   noDisengage?: { mark: <identifier> }   the creature that bears an effect of the item `mark` cast by the bearer of this feature
 *                                          can't take the Disengage action (Hunter's Rime: the creature marked by his Hunter's Mark)
 *   regainOnSlotRecovery?: <n>             the item gets n uses back when spell slots are recovered by Arcane Recovery (Bladesong)
 *   usageLimits.<id>.noArmor?: true        (core/turn/limits.mjs) the activity is refused in armor or with a Shield (Bladesong)
 *   endsWhen.with?: <item identifier>      the effect ends when an effect of the item of that identifier, borne by the SAME creature, ends:
 *                                          Frozen Haunt with the caster's Hunter's Mark (its concentration), Crown of Spellfire with Innate Sorcery
 *   endsWhen.shield?: true                 the effect ends when the bearer dons a Shield (Bladesong)
 *   endsWhen.twoHanded?: true              the effect ends when the bearer attacks with a weapon in two hands (Bladesong)
 */

import { isObject } from "./shared.mjs";

/** The errors of the keys of lot F8-A in an entry. */
export function validateFaerunF8A(entry, at, errors) {
  const w = entry.endsWhen;
  if ( isObject(w) ) {
    if ( ("with" in w) && !((typeof w.with === "string") && w.with) ) errors.push(`${at}endsWhen.with: an item identifier`);
    for ( const flag of ["shield", "twoHanded"] ) if ( (flag in w) && (w[flag] !== true) ) errors.push(`${at}endsWhen.${flag}: true or absent`);
  }
  if ( ("regainOnSlotRecovery" in entry) && !(Number.isInteger(entry.regainOnSlotRecovery) && (entry.regainOnSlotRecovery > 0)) ) errors.push(`${at}regainOnSlotRecovery: a positive whole number of uses`);
  if ( "noDisengage" in entry ) {
    const v = entry.noDisengage;
    if ( !isObject(v) || (typeof v.mark !== "string") || !v.mark || Object.keys(v).some(k => k !== "mark") ) errors.push(`${at}noDisengage: { mark: <item identifier> }`);
  }
}
