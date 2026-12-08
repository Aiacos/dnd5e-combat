/**
 * The weapon's damage added to a saving throw that replaces an attack roll (content key `weaponDamage`, Arcana lot 8, family F13 —
 * Piercing Shot, Seeking Shot). Pure: no Foundry.
 *
 * `weaponDamage: { activity, ammunition? }` — the damage roll of the item's activity also rolls the damage of the weapon the shot is made
 * with: an equipped weapon that fires ammunition (`ammunition: true`), else any equipped weapon. Half on a success, as the rest of the
 * activity's damage.
 */

const ID = /^[a-zA-Z0-9]{16}$/;

/** Validation: the errors, empty when valid. */
export function validateWeaponDamage(value, at="") {
  const ok = value && (typeof value === "object") && !Array.isArray(value) && ID.test(String(value.activity ?? ""))
    && (!("ammunition" in value) || (value.ammunition === true)) && Object.keys(value).every(k => ["activity", "ammunition"].includes(k));
  return ok ? [] : [`${at}weaponDamage: { activity (activity id), ammunition?: true }`];
}

/**
 * The weapon the shot is made with, among the actor's weapons: equipped, with an attack, and firing ammunition when the rule asks;
 * the first one, or null.
 * @param {{ammunition?: boolean}} rule
 * @param {Array<{id: string, equipped: boolean, hasAttack: boolean, ammunition: boolean}>} weapons
 */
export function shotWeapon(rule, weapons) {
  return (weapons ?? []).find(w => w.equipped && w.hasAttack && (!rule?.ammunition || w.ammunition))?.id ?? null;
}
