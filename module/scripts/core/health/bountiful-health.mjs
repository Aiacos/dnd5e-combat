/**
 * Heroes of Faerun F8 C, Boon of Bountiful Health: every gain of Temporary Hit Points is raised by a fixed amount (`tempHpBonus`), and a Hit
 * Die spent to regain Hit Points is rolled at its maximum (`hitDiceMaximum`, Superior Recuperation). Pure: no dependency on Foundry.
 */

/** Error messages for the two keys. */
export function validateBountiful(entry, at="") {
  const errors = [];
  if ( ("tempHpBonus" in entry) && !(Number.isInteger(entry.tempHpBonus) && (entry.tempHpBonus > 0)) ) errors.push(`${at}tempHpBonus: a positive whole number`);
  if ( ("hitDiceMaximum" in entry) && (entry.hitDiceMaximum !== true) ) errors.push(`${at}hitDiceMaximum: true or absent`);
  return errors;
}

/** F8 C (Boon of the Furious Storm): `spellSaveDisadvantageTypes` is a non-empty list of damage types. */
export function validateDisadvantageTypes(entry, at="") {
  if ( !("spellSaveDisadvantageTypes" in entry) ) return [];
  const list = entry.spellSaveDisadvantageTypes;
  return (Array.isArray(list) && list.length && list.every(t => (typeof t === "string") && t)) ? [] : [`${at}spellSaveDisadvantageTypes: a list of damage types`];
}

/**
 * A formula with each die at its maximum: "max(1, 1d8 + @abilities.con.mod)" becomes "max(1, 8 + @abilities.con.mod)", "2d10 + 3" "20 + 3".
 * @param {string} formula
 * @returns {string}
 */
export function maximizeDice(formula) {
  return String(formula ?? "").replace(/\b(\d*)d(\d+)\b/gi, (_, n, faces) => String((Number(n) || 1) * Number(faces)));
}

/** The Temporary Hit Points really gained: what the effect gives, plus the bonus (nothing gained: nothing added). */
export function boostedTempHp(amount, bonus) {
  return (Number(amount) > 0) ? Number(amount) + (Number(bonus) || 0) : Number(amount);
}
