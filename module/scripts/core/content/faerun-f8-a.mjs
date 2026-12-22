/**
 * Heroes of Faerun lot F8-A (subclass features): the schema notes and the validation of the content keys that lot added. Pure.
 *
 *   noDisengage?: { mark: <identifier> }   the creature that bears an effect of the item `mark` cast by the bearer of this feature
 *                                          can't take the Disengage action (Hunter's Rime: the creature marked by his Hunter's Mark)
 *   aura.chosenResistance?: { types, activity }  the aura's changes are one Resistance among `types`, chosen by the bearer (flag of the item):
 *                                          `activity` (used out of combat) asks the type; at the start of his turn in combat he may change it (Aura of Elemental Shielding)
 *   afterTeleport.options[].item?: <identifier>  the activity sits on another item of the actor (Aura of Malevolence's damage is on Bloodthirst)
 *   afterTeleport.options[].pick?: true    the creatures are picked from the Core's list (pickTargets), none designated by the teleport
 *   regainOnSlotRecovery?: <n>             the item gets n uses back when spell slots are recovered by Arcane Recovery (Bladesong)
 *   weaponAbilityIfHigher?: <ability key>|"spellcasting"  the ability (`int`, or the spell's own ability) the feature's weapon enchantment offers next to the weapon's own abilities: it is used for
 *                                          attack and damage rolls only when its modifier is the higher (Bladesong, Bladework; Shillelagh: runtime/effects/weapon-ability.mjs)
 *   usageLimits.<id>.noArmor?: true        (core/turn/limits.mjs) the activity is refused in armor or with a Shield (Bladesong)
 *   endsWhen.with?: <item identifier>      the effect ends when an effect of the item of that identifier, borne by the SAME creature, ends:
 *                                          Frozen Haunt with the caster's Hunter's Mark (its concentration), Crown of Spellfire with Innate Sorcery
 *   endsWhen.shield?: true                 the effect ends when the bearer dons a Shield (Bladesong)
 *   endsWhen.twoHanded?: true              the effect ends when the bearer attacks with a weapon in two hands (Bladesong)
 */

import { isObject, isId } from "./shared.mjs";

const ABILITIES = Object.freeze(["str", "dex", "con", "int", "wis", "cha"]);


/** The errors of the keys of lot F8-A in an entry. */
export function validateFaerunF8A(entry, at, errors) {
  const w = entry.endsWhen;
  if ( isObject(w) ) {
    if ( ("with" in w) && !((typeof w.with === "string") && w.with) ) errors.push(`${at}endsWhen.with: an item identifier`);
    for ( const flag of ["shield", "twoHanded"] ) if ( (flag in w) && (w[flag] !== true) ) errors.push(`${at}endsWhen.${flag}: true or absent`);
  }
  if ( ("regainOnSlotRecovery" in entry) && !(Number.isInteger(entry.regainOnSlotRecovery) && (entry.regainOnSlotRecovery > 0)) ) errors.push(`${at}regainOnSlotRecovery: a positive whole number of uses`);
  if ( isObject(entry.aura) && ("chosenResistance" in entry.aura) ) {
    const c = entry.aura.chosenResistance;
    if ( !isObject(c) || !Array.isArray(c.types) || !c.types.length || !c.types.every(t => (typeof t === "string") && t) || !isId(c.activity)
      || Object.keys(c).some(k => !["types", "activity"].includes(k)) ) errors.push(`${at}aura.chosenResistance: { types: [damage types], activity: activity id }`);
  }
  for ( const o of (isObject(entry.afterTeleport) && Array.isArray(entry.afterTeleport.options)) ? entry.afterTeleport.options : [] ) {
    if ( !isObject(o) ) continue;
    if ( ("item" in o) && !((typeof o.item === "string") && o.item) ) errors.push(`${at}afterTeleport.options[].item: an item identifier`);
    if ( ("pick" in o) && (o.pick !== true) ) errors.push(`${at}afterTeleport.options[].pick: true or absent`);
  }
  if ( ("weaponAbilityIfHigher" in entry) && ![...ABILITIES, "spellcasting"].includes(entry.weaponAbilityIfHigher) ) errors.push(`${at}weaponAbilityIfHigher: an ability key (str, dex, con, int, wis, cha) or "spellcasting"`);
  if ( "noDisengage" in entry ) {
    const v = entry.noDisengage;
    if ( !isObject(v) || (typeof v.mark !== "string") || !v.mark || Object.keys(v).some(k => k !== "mark") ) errors.push(`${at}noDisengage: { mark: <item identifier> }`);
  }
}
