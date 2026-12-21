/**
 * Bladesong, Bladework (content key `weaponAbilityIfHigher`, core/content/faerun-f8-a.mjs): the song lets the Wizard use Intelligence for weapon
 * attack and damage rolls "instead of" Strength or Dexterity. The project owner's reading (2026-12-21): automatic, and Intelligence is used only
 * when it is higher than the ability the attack would use otherwise.
 *
 * The premium module puts an enchantment on each proficient weapon that OVERRIDES the attack ability with Intelligence, so a lower Intelligence
 * was forced. dnd5e already picks, among the abilities an attack offers (`attack.abilities`), the one with the highest modifier: the change is
 * rewritten to ADD Intelligence to that set instead of replacing the ability. Pure.
 */

const ATTACK_ABILITY = "activities[attack].attack.ability";
const ATTACK_ABILITIES = "activities[attack].attack.abilities";

/**
 * The changes of the enchantment with the ability forced by the module turned into an ability offered. Changes that do not force that ability
 * (or force another one) are left as they are.
 * @param {Array<{key: string, type?: string, value: *}>} changes
 * @param {string} ability  The ability the feature may use (`int`).
 * @returns {Array<object>|null} The rewritten changes, or null when none was forcing that ability (nothing to write).
 */
export function offerAbilityChanges(changes, ability) {
  let touched = false;
  const out = (changes ?? []).map(c => {
    if ( (c?.key !== ATTACK_ABILITY) || (String(c.value) !== ability) ) return c;
    touched = true;
    return { ...c, key: ATTACK_ABILITIES, type: "add" };
  });
  return touched ? out : null;
}
