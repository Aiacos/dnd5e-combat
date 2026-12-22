/**
 * The ability of an attack whose weapon bears an enchantment that offers one (Shillelagh, Pact of the Blade, Bladesong:
 * core/characters/weapon-ability.mjs). dnd5e's own choice is the highest modifier, but it first takes back the ability of the last roll of that
 * weapon (`flags.dnd5e.last.<activity>.ability`): a staff swung with Strength before Shillelagh would keep Strength. Read only.
 */

import { ATTACK_ABILITIES } from "../../core/characters/weapon-ability.mjs";

/**
 * The ability to roll with: the attack's best one when an enchantment offers it and it beats `ability`, else `ability` as it is.
 * @param {Activity} activity
 * @param {string|undefined} ability  The remembered (or already chosen) ability.
 */
export function offeredAbilityOf(activity, ability) {
  const offers = activity?.item?.effects?.some(e => (e.type === "enchantment") && e.active
    && (e.system?.changes ?? []).some(c => c.key === ATTACK_ABILITIES));
  if ( !offers || !activity.ability ) return ability;
  const mod = key => activity.actor?.system.abilities?.[key]?.mod ?? -Infinity;
  return (mod(activity.ability) > mod(ability)) ? activity.ability : ability;
}
