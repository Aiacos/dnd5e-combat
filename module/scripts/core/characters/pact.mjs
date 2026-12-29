/**
 * Pact Weapon (SPEC §16.45, `pact` key of core/content/content.mjs): the "Pact Weapon" enchantment of the PHB 2.2.0 makes the
 * weapon proficient and a focus, and **adds** the Necrotic, Psychic and Radiant types to its damage (one would choose on each
 * roll); it does not apply Charisma. PHB 2024: the warlock can attack and hit with Charisma rather than Strength or
 * Dexterity, and choose between Necrotic, Psychic, Radiant damage or the weapon's own type. The type is chosen **on each
 * attack** (user's request, 2026-09-26: adapter/engine/messages.mjs, `damageTypeChoices`): the added types stay, unless a type
 * is imposed. Pure functions.
 *
 * "Can use" Charisma (the project owner's decision, 2026-12-22): it is offered next to the weapon's own abilities, the highest modifier is used.
 */

import { offeredAbility } from "./weapon-ability.mjs";

/** Where the module adds the pact's types: both damage parts (2.2.0), or the shortcut dnd5e spreads over them (3.0.0). */
const ADDED_TYPE_KEYS = Object.freeze(["system.damage.base.types", "system.damage.versatile.types", "system.damage.types"]);
const TYPE_KEYS = Object.freeze(["system.damage.base.types", "system.damage.versatile.types"]);

/** The name change with our suffix: an "override" (3.0.0) keeps the weapon's name where dnd5e reads "{}", an "add" (2.2.0) only appends. */
const renamed = (change, suffix) => (change.type === "override") ? `{}${suffix}` : suffix;

/**
 * The enchantment's changes, rewritten according to the choice.
 * @param {Array<{key: string, type: string, value: *}>} changes  Those of dnd5e's profile.
 * @param {{damageTypes: string[], chosen: string|null, ability?: string|null, suffix?: string|null}} options
 *        `chosen`: one of the `damageTypes` imposed, or null (all remain: the choice is made on each attack); `ability`: the
 *        ability offered to the weapon's attacks (`cha`); `suffix`: what is appended to the weapon's name.
 */
export function rewritePactChanges(changes, { damageTypes, chosen=null, ability=null, suffix=null }) {
  const imposed = chosen && damageTypes.includes(chosen);
  const out = (changes ?? []).filter(c => !(imposed && ADDED_TYPE_KEYS.includes(c.key) && damageTypes.includes(String(c.value))))
    .map(c => ((c.key === "name") && suffix) ? { ...c, value: renamed(c, suffix) } : c);
  if ( imposed ) for ( const key of TYPE_KEYS ) out.push({ key, type: "override", value: chosen, phase: "initial" });
  if ( ability ) out.push(offeredAbility(ability));
  return out;
}
