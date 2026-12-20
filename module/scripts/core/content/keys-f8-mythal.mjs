/**
 * Heroes of Faerun F8, Mythal Touched: validation of the content key this piece adds. Pure.
 *  - `mythalTable: { activity, table, armor, burst, gravity, stun }`  Mythal Ward: once the Reaction `activity` of the item is used (a spell attack
 *    hit the bearer, or it failed a save against a spell), the d20 table `table` (RollTable uuid) is rolled in chat and its outcome played
 *    (core/items/mythal-table.mjs, runtime/items/mythal-table.mjs): `burst`, `gravity`, `stun` are the item's save activities per ability the
 *    feat increased (`{ int, wis, cha }`: the DC is that ability's), their radius their template's; `armor` the item's effect of +2 AC.
 */

import { isId, isObject } from "./shared.mjs";
import { MYTHAL_ABILITIES } from "../items/mythal-table.mjs";

const perAbility = v => isObject(v) && (Object.keys(v).length === MYTHAL_ABILITIES.length) && MYTHAL_ABILITIES.every(a => isId(v[a]));

/** @returns {string[]} The errors of the piece's key found in the entry. */
export function f8MythalKeyErrors(entry, at) {
  if ( !("mythalTable" in entry) ) return [];
  const v = entry.mythalTable;
  const keys = ["activity", "table", "armor", "burst", "gravity", "stun"];
  const ok = isObject(v) && Object.keys(v).every(k => keys.includes(k)) && isId(v.activity) && isId(v.armor)
    && (typeof v.table === "string") && /RollTable\.[A-Za-z0-9]{16}$/.test(v.table) && ["burst", "gravity", "stun"].every(k => perAbility(v[k]));
  return ok ? [] : [`${at}mythalTable: { activity, table: RollTable uuid, armor: effect id, burst|gravity|stun: { int, wis, cha: activity id } }`];
}
