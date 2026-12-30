/**
 * Core#523: the reach a stat block prints and its compendium data does not carry (`system.range.reach` empty, which dnd5e reads as
 * 5 ft, or another value), as a data fix (core/content/data-fixes.mjs) of a single creature's attack. Pure functions: the table comes as
 * an argument.
 */
import { sourceKeys } from "./source-keys.mjs";

/** Feet, in the unit of the item: a translation module may have turned its range into metres. Null: a unit no reach is written in. */
function inUnits(feet, units) {
  if ( !units || (units === "ft") ) return feet;
  return (units === "m") ? Math.round(feet * 3) / 10 : null;
}

/**
 * The fix of an attack's reach, or null when the table says nothing of it. `from`: the compendium's own value, none (null) or a wrong
 * one — a reach typed by hand stays.
 * @param {Record<string, number|{wrong: number, feet: number}>} table  "actor id.item id" -> feet (content/monster-reaches.mjs).
 * @param {object} item                      Source data of the item.
 * @param {{source: string|null, id: string|null}} owner  The creature: uuid of its compendium source, its own id.
 * @returns {object[]|null}
 */
export function reachFixes(table, item, { source=null, id=null }={}) {
  if ( item?.type !== "weapon" ) return null;
  const from = { itemId: item._id ?? null, actorSource: source, actorId: id };
  // The item's own id, then the one of its source: an attack put back on the creature from the features compendium has a new id.
  const itemSource = item._stats?.compendiumSource ?? item.flags?.dnd5e?.sourceId ?? null;
  const key = [...sourceKeys(from), ...sourceKeys({ ...from, itemSource })].find(k => Object.hasOwn(table, k));
  if ( !key ) return null;
  const { feet, wrong=null } = (typeof table[key] === "number") ? { feet: table[key] } : table[key];
  const units = item.system?.range?.units;
  const value = inUnits(feet, units);
  return value ? [{ path: "system.range.reach", from: (wrong === null) ? null : inUnits(wrong, units), value }] : null;
}
