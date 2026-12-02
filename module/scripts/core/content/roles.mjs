/**
 * Role fallbacks for shipped rules (journal §596): `roles: { "<16-character id>": "<selector>" }` beside the rule, whose body keeps
 * citing ids. Pure, no dependency on Foundry.
 *
 * A rule written for the ids of the official item finds nothing on the same spell brought by another tool (an importer, a home copy):
 * the identifier matches, the ids do not. `roles` tells, for each id the rule cites on the item, what it is (a role selector, see
 * ./selectors.mjs), so the rule can land on such a copy too — WITHOUT putting at risk what works today:
 *
 *  - THE ID FIRST. When every id of `roles` is on the item, the entry is returned as it is (the same object) and no selector is ever
 *    resolved: the official item, and any item that carries those ids, reads exactly what it read before `roles` existed.
 *  - ONLY WHEN AN ID IS MISSING is its selector tried, and ALL OR NOTHING: every missing id must resolve, each to an id the entry
 *    does not cite already and that no other missing id took; then the missing ids are replaced by what their selectors designate,
 *    everywhere in the entry (as a value or as a map key) except `dataFixes`, which repair the official data by its own ids. If one of
 *    them does not resolve, the entry is returned as it is — the reading of today.
 *  - No rank in a fallback (validated): a rank picks the n-th match, and on another layout it would pick the wrong one silently,
 *    where a data or name selector fails closed.
 */
import { isDocId, isObject, readSelector } from "./shared.mjs";

/** Validation of the `roles` key: a map of ids to rankless selectors (on the activity and on the effect part). */
export function validateRoles(roles, at="") {
  if ( !isObject(roles) || !Object.keys(roles).length ) return [`${at}roles: { <activity or effect id>: <selector without rank> }`];
  const errors = [];
  for ( const [id, selector] of Object.entries(roles) ) {
    const parsed = readSelector(selector);
    if ( !isDocId(id) ) errors.push(`${at}roles.${id}: an activity or effect id (16 characters)`);
    else if ( !parsed ) errors.push(`${at}roles.${id}: a role selector (@save:wis, @effect:prone…)`);
    else if ( (parsed.rank !== null) || (parsed.effect && (parsed.effect.rank !== null)) ) errors.push(`${at}roles.${id}: no rank in a fallback`);
  }
  return errors;
}

/** Every string an entry cites, as a value or as a map key (`dataFixes` aside). */
export function citedStrings(value, acc=new Set()) {
  if ( typeof value === "string" ) acc.add(value);
  else if ( Array.isArray(value) ) for ( const v of value ) citedStrings(v, acc);
  else if ( isObject(value) ) for ( const [k, v] of Object.entries(value) ) {
    if ( k === "dataFixes" ) continue;
    acc.add(k);
    citedStrings(v, acc);
  }
  return acc;
}

/** A deep copy with each id of `map` replaced, as a value or as a map key; `dataFixes` and `roles` are kept as written. */
function swap(value, map) {
  if ( typeof value === "string" ) return map.get(value) ?? value;
  if ( Array.isArray(value) ) return value.map(v => swap(v, map));
  if ( !isObject(value) ) return value;
  const out = {};
  for ( const [k, v] of Object.entries(value) ) {
    if ( (k === "dataFixes") || (k === "roles") ) { out[k] = v; continue; }
    out[map.get(k) ?? k] = swap(v, map);
  }
  return out;
}

/**
 * An entry read for one item, its `roles` applied.
 * @param {object|null} entry
 * @param {(id: string) => boolean} present   Whether the item carries this activity or effect id.
 * @param {(selector: string) => {id: string|null, reason: string|null}} locate   Resolves a selector on the item. Called ONLY when
 *        an id of `roles` is missing from the item.
 * @param {Record<string, string>} [roles]   The fallbacks: the entry's own `roles` by default; the shipped ones live beside the
 *        shipped table (content/index.mjs `SHIPPED_ROLES`), not in its entries.
 * @returns {{entry: object|null, roles: Array<{id: string, selector: string, via: "id"|"selector"|"none", to: string|null,
 *   reason: string|null}>}}
 *   `entry`: the same object when nothing was replaced. `roles`: one line per id of `roles` — `via: "id"` the item carries it;
 *   `"selector"` it was missing and its selector designates `to`; `"none"` it was missing and the entry was left as it is (`reason`:
 *   `none`/`several` from the selector, `taken` when it designates an id the entry already cites or another fallback took,
 *   `blocked` when it resolved but another missing id did not).
 */
export function applyRoles(entry, present, locate, roles=(isObject(entry) ? entry.roles : null)) {
  if ( !isObject(entry) ) return { entry: entry ?? null, roles: [] };
  if ( !isObject(roles) ) return { entry: entry ?? null, roles: [] };
  const ids = Object.keys(roles);
  const missing = ids.filter(id => !present(id));
  if ( !missing.length ) return { entry, roles: ids.map(id => ({ id, selector: roles[id], via: "id", to: id, reason: null })) };
  const cited = citedStrings(entry);
  const map = new Map();
  const lines = new Map(ids.filter(id => !missing.includes(id)).map(id => [id, { id, selector: roles[id], via: "id", to: id, reason: null }]));
  let ok = true;
  for ( const id of missing ) {
    const { id: to, reason } = locate(roles[id]);
    let why = to ? null : (reason ?? "none");
    if ( to && (cited.has(to) || [...map.values()].includes(to)) ) why = "taken";
    if ( why ) ok = false;
    else map.set(id, to);
    lines.set(id, { id, selector: roles[id], via: why ? "none" : "selector", to: why ? null : to, reason: why });
  }
  const report = ids.map(id => lines.get(id));
  if ( !ok ) {
    for ( const line of report ) if ( line.via === "selector" ) Object.assign(line, { via: "none", to: null, reason: "blocked" });
    return { entry, roles: report };
  }
  return { entry: swap(entry, map), roles: report };
}
