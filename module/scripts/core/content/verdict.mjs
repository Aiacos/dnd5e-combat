/**
 * The verdict on an item: what the engine reads for it, layer by layer, and where each rule comes from. Pure, no dependency on
 * Foundry — the adapter (adapter/verdict.mjs) hands over the layers it read on the living item.
 *
 * The verdict says what is DECLARED, never that it was played: `rules` means "the engine reads rules for this item", not "tested".
 * It names no mechanic the engine does not read: what an item's text asks for and no rule covers is a text reader's work, not this one's.
 */

import { isObject } from "./shared.mjs";
import { MERGE, mergeEntries } from "./merge.mjs";

/**
 * `rules`: at least one layer declares a rule key. `data`: no rule, but the item has activities — dnd5e's data and the engine's
 * general rules resolve them (attack, save, damage, healing…). `none`: neither.
 */
export const VERDICT_STATUSES = Object.freeze(["rules", "data", "none"]);

/** The layers, from the least to the most specific — the order `contentOf` merges them in. */
export const VERDICT_LAYERS = Object.freeze(["text", "enchant", "shipped", "registered", "world", "item"]);

/**
 * Keys that repair an item's data and say nothing of its rules: an entry that only carries these is not an automated item
 * (issue #243: a data fix alone does not mean the rest was written).
 */
export const DATA_ONLY_KEYS = Object.freeze(["dataFixes", "spellFixes"]);

const RANK = new Map(Object.keys(MERGE).map((key, rank) => [key, rank]));
const sortKeys = keys => keys.sort((a, b) => RANK.get(a) - RANK.get(b));

/** A stable text of a value, whatever the order its object keys were written in — to compare two readings of one key. */
function canonical(value) {
  if ( Array.isArray(value) ) return `[${value.map(canonical).join(",")}]`;
  if ( isObject(value) ) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

/**
 * @param {object} input
 * @param {{id: string|null, from: string|null}} input.identifier   What `identifierOf` returned.
 * @param {Array<{layer: string, source?: string|null, entry: object|null}>} input.layers
 *        The layers read on the item, in merge order. `source`: who brought a `registered` table (a module id, a pack).
 * @param {string[]} [input.activities]   The type of each activity of the item.
 * @param {number} [input.effects]        How many effects the item carries.
 * @param {boolean} [input.applies]       Whether per-item content applies at the current automation level.
 * @returns {{
 *   status: "rules"|"data"|"none", applies: boolean, identifier: string|null, identifierFrom: string|null,
 *   layers: Array<{layer: string, source: string|null, keys: string[], redundant: string[]}>,
 *   keys: string[], dataOnly: boolean, data: {activities: Record<string, number>, effects: number}
 * }}
 *   `layers`: only those that declare something. `redundant`: the keys of a layer whose value changes nothing — the layers below
 *   already give the same reading (for the author of a table: a rule the engine now covers by itself).
 *   `keys`: the keys of the merged entry. `dataOnly`: the entry only repairs data (see `DATA_ONLY_KEYS`).
 */
export function verdictFrom({ identifier, layers=[], activities=[], effects=0, applies=true }={}) {
  const read = [];
  let below = null;
  for ( const { layer, source=null, entry } of layers ) {
    if ( !VERDICT_LAYERS.includes(layer) ) throw new Error(`verdict: unknown layer "${layer}"`);
    if ( !isObject(entry) ) continue;
    const keys = sortKeys(Object.keys(entry).filter(key => RANK.has(key)));
    if ( !keys.length ) continue;
    const merged = mergeEntries([below, entry]);
    const redundant = below ? keys.filter(key => (key in below) && (canonical(merged[key]) === canonical(below[key]))) : [];
    read.push({ layer, source, keys, redundant });
    below = merged;
  }
  const keys = below ? Object.keys(below) : [];
  const ruleKeys = keys.filter(key => !DATA_ONLY_KEYS.includes(key));
  const counts = {};
  for ( const type of activities ) if ( type ) counts[type] = (counts[type] ?? 0) + 1;
  const status = ruleKeys.length ? "rules" : (Object.keys(counts).length ? "data" : "none");
  return {
    status, applies: !!applies, identifier: identifier?.id ?? null, identifierFrom: identifier?.from ?? null,
    layers: read, keys, dataOnly: !!keys.length && !ruleKeys.length,
    data: { activities: counts, effects: Number(effects) || 0 }
  };
}
