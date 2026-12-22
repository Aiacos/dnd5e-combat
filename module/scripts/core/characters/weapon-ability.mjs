/**
 * Bladesong, Bladework (content key `weaponAbilityIfHigher`, core/content/faerun-f8-a.mjs): the song lets the Wizard use Intelligence for weapon
 * attack and damage rolls "instead of" Strength or Dexterity. The project owner's reading (2026-12-21): automatic, and Intelligence is used only
 * when it is higher than the ability the attack would use otherwise.
 *
 * The premium module puts an enchantment on each proficient weapon that OVERRIDES the attack ability with Intelligence, so a lower Intelligence
 * was forced. dnd5e already picks, among the abilities an attack offers (`attack.abilities`), the one with the highest modifier: the change is
 * rewritten to ADD Intelligence to that set instead of replacing the ability. Pure.
 *
 * Shillelagh: the spellcasting ability may be used instead of Strength. Its enchantment takes the ability away ("none") and adds the better
 * modifier as a flat bonus: the numbers are right, but the attack message names no ability and what follows from it (Topple's DC, Graze) counts
 * no modifier. The spell's ability is offered the same way, and the flat bonuses, now the modifier itself, are taken out.
 */

const ATTACK_ABILITY = "activities[attack].attack.ability";
export const ATTACK_ABILITIES = "activities[attack].attack.abilities";
/** Where an enchantment without ability adds the better modifier itself, and the formula it writes there. */
const FLAT_KEYS = Object.freeze(["activities[attack].attack.bonus", "system.damage.base.bonus", "system.damage.versatile.bonus"]);
const BETTER_MODIFIER = "max(@abilities.str.mod,@attributes.spell.mod)";

/** The change that offers `ability` next to the attack's own abilities. */
export const offeredAbility = ability => ({ key: ATTACK_ABILITIES, type: "add", value: ability, phase: "initial" });

/**
 * The changes of the enchantment with the ability forced by the module turned into an ability offered. Changes that do not force that ability
 * (or force another one) are left as they are. An ability taken away ("none") is replaced too, only together with the flat bonuses that stand
 * for it on the attack and the damage.
 * @param {Array<{key: string, type?: string, value: *}>} changes
 * @param {string} ability  The ability the feature may use (`int`).
 * @returns {Array<object>|null} The rewritten changes, or null when none was forcing that ability (nothing to write).
 */
export function offerAbilityChanges(changes, ability) {
  const isFlat = c => FLAT_KEYS.includes(c?.key) && (String(c.value).replace(/\s/g, "") === BETTER_MODIFIER);
  const flatKeys = new Set((changes ?? []).filter(isFlat).map(c => c.key));
  const replacesNone = FLAT_KEYS.every(key => flatKeys.has(key));
  let touched = false;
  const out = (changes ?? []).map(c => {
    if ( (c?.key !== ATTACK_ABILITY) || !((String(c.value) === ability) || (replacesNone && (c.value === "none"))) ) return c;
    touched = true;
    return { ...c, key: ATTACK_ABILITIES, type: "add", value: ability };
  });
  if ( !touched ) return null;
  return replacesNone ? out.filter(c => !isFlat(c)) : out;
}
