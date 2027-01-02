/**
 * What an item replaced by its official version takes along: everything that belongs to this copy of it, on this sheet. Pure.
 * What describes the item (its text, damage, bonus, price) is the official version's: the option and the preview say so.
 */
const get = (data, path) => path.split(".").reduce((o, k) => o?.[k], data);
const set = (data, path, value) => {
  const keys = path.split("."), last = keys.pop();
  let at = data;
  for ( const k of keys ) at = (at[k] && (typeof at[k] === "object")) ? at[k] : (at[k] = {});
  at[last] = structuredClone(value);
};

/** State of any item, of a spell, and of an object that can be owned, held, worn, filled or damaged. */
const ANY = ["uses.spent", "container"];
const SPELL = ["method", "prepared", "sourceItem", "sourceClass", "classIdentifier", "ability"];
const PHYSICAL = ["quantity", "equipped", "attuned", "attunement", "identified", "unidentified", "currency", "hp.value", "crew.value"];

/**
 * Copies onto `data` (the official version's source data, changed in place) the state of the item it replaces.
 * @param {object} data  Official source data.
 * @param {object} old   The replaced item's source data.
 * @param {{ physical: boolean }} facts  Is it an object (weapon, equipment, container…)?
 * @returns {object}  `data`
 */
export function carryState(data, old, { physical }) {
  const s = old.system ?? {};
  data.system ??= {};
  for ( const path of [...ANY, ...((old.type === "spell") ? SPELL : []), ...(physical ? PHYSICAL : [])] ) {
    const value = get(s, path);
    if ( value !== undefined ) set(data.system, path, value);
  }
  // A proficiency set by hand for this sheet; null means "as the character's proficiencies say".
  if ( physical && (typeof s.proficient === "number") ) data.system.proficient = s.proficient;
  for ( const [id, activity] of Object.entries(s.activities ?? {}) ) {
    if ( data.system.activities?.[id] && (activity?.uses?.spent !== undefined) ) set(data.system.activities[id], "uses.spent", activity.uses.spent);
  }
  return data;
}

/**
 * The enchantments at work on the replaced item (a magic weapon's, an infusion, a feature's improvement, the colour chosen for a
 * Dragon Scale Mail) and what came with them (effects and activities flagged `flags.dnd5e.dependentOn`), absent from the official version.
 * @param {object} old       The replaced item's source data.
 * @param {object} official  The official version's source data.
 * @returns {{ effects: object[], activities: Record<string, object> }}
 */
export function appliedEnchantments(old, official) {
  const known = new Set((official?.effects ?? []).map(e => e._id));
  const own = (old?.effects ?? []).filter(e => !known.has(e._id));
  const applied = own.filter(e => (e.type === "enchantment") && (e.transfer === true) && (e.disabled !== true));
  const depends = doc => {
    const on = String(doc?.flags?.dnd5e?.dependentOn ?? "");
    return !!on && applied.some(e => (on === e._id) || on.endsWith(`.ActiveEffect.${e._id}`));
  };
  return { effects: [...applied, ...own.filter(e => !applied.includes(e) && depends(e))],
    activities: Object.fromEntries(Object.entries(old?.system?.activities ?? {}).filter(([, a]) => depends(a))) };
}

/** Puts them on the official version's data (changed in place), as they were. */
export function keepEnchantments(data, old) {
  const { effects, activities } = appliedEnchantments(old, data);
  if ( effects.length ) data.effects = [...(data.effects ?? []), ...structuredClone(effects)];
  if ( Object.keys(activities).length ) data.system.activities = { ...(data.system.activities ?? {}), ...structuredClone(activities) };
  return data;
}

/** The names of the effects of the replaced item that the official version does not have and that are not carried over. */
export function effectsNotCarried(old, official) {
  const kept = new Set([...appliedEnchantments(old, official).effects, ...(official?.effects ?? [])].map(e => e._id));
  return (old?.effects ?? []).filter(e => !kept.has(e._id)).map(e => e.name);
}
