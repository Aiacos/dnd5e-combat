/**
 * The verdict on an item: what the engine reads for it, layer by layer, and where each rule comes from. Pure, no dependency on
 * Foundry — the adapter (adapter/content/verdict.mjs) hands over the layers it read on the living item.
 *
 * The verdict says what is DECLARED, never that it was played: `rules` means "the engine reads rules for this item", not "tested".
 * It names no mechanic the engine does not read: what an item's text asks for and no rule covers is a text reader's work, not this one's.
 */

import { isObject } from "./shared.mjs";
import { MERGE, mergeEntries } from "./merge.mjs";

/**
 * `rules`: at least one layer declares a rule key. `engine`: no rule key, but the engine handles the item in its own code
 * (`handled`: Multiattack, Extra Attack, the spells a feature casts… core/content/handled.mjs). `data`: neither, but the item has
 * activities — dnd5e's data and the engine's general rules resolve them (attack, save, damage, healing…). `none`: nothing of that.
 */
export const VERDICT_STATUSES = Object.freeze(["rules", "engine", "data", "none"]);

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
 * @param {{id: string|null, from: string|null, alias?: string}} input.identifier   `alias`: with `from: "alias"`, the identifier
 *        the item would have had without the alias.
 * @param {Array<{layer: string, source?: string|null, entry: object|null, unresolved?: Array<{key: string, selector: string, reason?: string}>,
 *        resolved?: Array<{key: string, selector: string, id: string}>}>} input.layers
 *        The layers read on the item, in merge order, role selectors already resolved. `source`: who brought a `registered` table
 *        (a module id, a pack). `unresolved`: the selectors of that layer that found nothing on the item (or several), the key they
 *        dropped and why. `resolved`: the ones that designate one activity or effect, and its id.
 * @param {string[]} [input.activities]   The type of each activity of the item.
 * @param {number} [input.effects]        How many effects the item carries.
 * @param {boolean} [input.applies]       Whether per-item content applies at the current automation level.
 * @param {string[]} [input.handled]      What the engine handles for the item in its own code (`HANDLED_CODES`).
 * @param {boolean} [input.withoutDas]    The item is on the world's "without DAS" list: nothing below is read in play.
 * @returns {{
 *   status: "rules"|"engine"|"data"|"none", applies: boolean, withoutDas: boolean, handled: string[], identifier: string|null, identifierFrom: string|null, alias: string|null,
 *   layers: Array<{layer: string, source: string|null, keys: string[], redundant: string[], unresolved: string[]}>,
 *   keys: string[], dataOnly: boolean, data: {activities: Record<string, number>, effects: number},
 *   unresolved: Array<{layer: string, source: string|null, key: string, selector: string, reason: string|null}>,
 *   selectors: Array<{layer: string, source: string|null, key: string, selector: string, id: string}>,
 *   roles: Array<{layer: string, source: string|null, id: string, selector: string, via: "id"|"selector"|"none", to: string|null, reason: string|null}>
 * }}
 *   `withoutDas`: the item is on the world's "without DAS" list — the status and the layers say what the engine WOULD read; in
 *   play it reads none of it and the item is used by dnd5e alone.
 *   `roles` (§597): for each id a table's rule cites with a fallback (core/content/roles.mjs), which of the two designated it on this
 *   item — `id` (the item carries it), `selector` (it was missing, the selector designates `to`), `none` (missing, rule read as written).
 *   `alias`: the identifier the item carries, when it is read under another one through an alias.
 *   `layers`: only those that declare something, or cite a selector that found nothing. `unresolved` (of a layer): those selectors;
 *   (of the verdict): each of them with the entry key it dropped and why (`none`, `several`) — a rule written for an activity or an
 *   effect this item lacks, or cannot tell apart. `selectors`: each selector that resolved, with the id it designates on the item. `redundant`: the keys of a layer whose value changes nothing — the layers below
 *   already give the same reading (for the author of a table: a rule the engine now covers by itself).
 *   `keys`: the keys of the merged entry. `dataOnly`: the entry only repairs data (see `DATA_ONLY_KEYS`).
 */
export function verdictFrom({ identifier, layers=[], activities=[], effects=0, applies=true, handled=[], withoutDas=false }={}) {
  const read = [];
  let below = null;
  const unresolved = [];
  const selectors = [];
  const roles = [];
  for ( const { layer, source=null, entry, unresolved: lost=[], resolved: met=[], roles: fallbacks=[] } of layers ) {
    for ( const line of fallbacks ) roles.push({ layer, source, ...line });
    if ( !VERDICT_LAYERS.includes(layer) ) throw new Error(`verdict: unknown layer "${layer}"`);
    for ( const { key, selector, reason=null } of lost ) unresolved.push({ layer, source, key, selector, reason });
    for ( const { key, selector, id } of met ) selectors.push({ layer, source, key, selector, id });
    const missing = [...new Set(lost.map(u => u.selector))];
    const keys = isObject(entry) ? sortKeys(Object.keys(entry).filter(key => RANK.has(key))) : [];
    if ( !keys.length ) {
      if ( missing.length ) read.push({ layer, source, keys: [], redundant: [], unresolved: missing });
      continue;
    }
    const merged = mergeEntries([below, entry]);
    const redundant = below ? keys.filter(key => (key in below) && (canonical(merged[key]) === canonical(below[key]))) : [];
    read.push({ layer, source, keys, redundant, unresolved: missing });
    below = merged;
  }
  const keys = below ? Object.keys(below) : [];
  const ruleKeys = keys.filter(key => !DATA_ONLY_KEYS.includes(key));
  const counts = {};
  for ( const type of activities ) if ( type ) counts[type] = (counts[type] ?? 0) + 1;
  const engine = Array.isArray(handled) ? [...new Set(handled.filter(code => typeof code === "string"))] : [];
  const status = ruleKeys.length ? "rules" : (engine.length ? "engine" : (Object.keys(counts).length ? "data" : "none"));
  return {
    status, applies: !!applies, withoutDas: !!withoutDas, handled: engine, identifier: identifier?.id ?? null, identifierFrom: identifier?.from ?? null,
    alias: (identifier?.from === "alias") ? (identifier.alias ?? null) : null,
    layers: read, keys, dataOnly: !!keys.length && !ruleKeys.length,
    data: { activities: counts, effects: Number(effects) || 0 }, unresolved, selectors, roles
  };
}
