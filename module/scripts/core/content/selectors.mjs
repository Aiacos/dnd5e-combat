/**
 * Role selectors: citing an activity or an effect of an item by what it is instead of by its 16-character document id. Pure, no
 * dependency on Foundry.
 *
 * A rule written for the ids of one compendium finds nothing on the same spell brought by another tool (an importer, a homebrew
 * copy): the identifier matches, the ids do not. Wherever an entry accepts an activity id or an effect id, it also accepts a
 * selector. The grammar is read in ./shared.mjs (`readSelector`):
 *
 *   @save               the item's only save activity              @save:wis        its only Wisdom save activity
 *   @damage:fire        its only activity dealing Fire damage      @attack:ranged   its only ranged attack activity
 *   @effect:restrained  its only effect with the Restrained status
 *   @save:wis/effect    the only effect its Wisdom save applies    @save/effect:prone   the effect with Prone that its save applies
 *   @save:2             its second save activity (rank: last resort)   @save:on-a-failed-save   the save activity of that name
 *
 * A word after the head is what the activity or the effect must show: a save or check ability, a damage or healing type, an attack
 * kind (melee, ranged, weapon, spell, unarmed), a status (effects), or its name in kebab-case. Data first: ranks shift when a source
 * adds an activity, and names change with the language (Babele translates them).
 *
 * FAIL CLOSED: without a rank, a selector designates something only when exactly ONE activity (or effect) matches; zero or several,
 * it resolves to nothing — never a guess. A rank (`:2`, always last) picks the n-th of what matches, in the order the sheet shows
 * (`sort`, then the order of the data).
 *
 * Selectors are turned into the item's real ids in ONE place, when an entry is read for an item (adapter/content/content.mjs): everything
 * downstream keeps reading ids. A selector that resolves to nothing drops the rule that cites it (never half a rule) and is
 * reported (`unresolved`, with why: `none` or `several`); the ones that resolve are reported too (`resolved`, with the id):
 *  - in `triggers`: the declaration that cites it;
 *  - as a direct key of a map (`usageLimits`, `ranges`, `effectChanges`…): that pair only;
 *  - anywhere else: the whole entry key.
 * A string that is exactly a selector is read as one wherever it stands in an entry.
 */

import { isObject, readSelector, SELECTOR_TYPES, SELECTOR_HEADS } from "./shared.mjs";

export { SELECTOR_TYPES, SELECTOR_HEADS, readSelector };

/** Whether a value is a well-formed selector. A malformed one (`@save:0`, `@spell`, `@save:`) is neither a selector nor an id. */
export const isSelector = v => !!readSelector(v);

/**
 * @param {string} selector
 * @returns {{head: string, words: string[], rank: number|null, effect: {words: string[], rank: number|null}|null}|null}
 *   null when it is not a selector.
 */
export const parseSelector = readSelector;

/** A name in kebab-case, accents dropped: how a selector cites the name of an activity or an effect. */
export const selectorName = name => String(name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Whether a value (an entry, a table of entries) cites a selector anywhere, as a value or as an object key. */
export function hasSelectors(value) {
  if ( typeof value === "string" ) return isSelector(value);
  if ( Array.isArray(value) ) return value.some(hasSelectors);
  if ( !isObject(value) ) return false;
  // §597: `roles` holds the fallbacks of the ids a rule cites (core/content/roles.mjs), read only when an id is missing — not selectors
  // the rule cites.
  for ( const key in value ) if ( (key !== "roles") && (isSelector(key) || hasSelectors(value[key])) ) return true;
  return false;
}

/**
 * What a selector resolves against: the activities and the effects of one item, in the order the sheet shows them.
 * `tags` (optional): what a word can match besides the name — an activity's save/check abilities, damage/healing types, attack kind
 * and classification; an effect's statuses. `effects` of an activity: the ids of the item's effects it applies.
 * @typedef {{activities: Array<{id: string, type: string, name?: string, tags?: string[], effects?: string[]}>,
 *   effects: Array<{id: string, name?: string, tags?: string[]}>}} ItemShape
 */

/** A text that changes whenever a selector could resolve differently: the cache key of a resolution. */
export const shapeSignature = shape => `${(shape?.activities ?? []).map(a => `${a.id}:${a.type}:${a.name ?? ""}:${(a.tags ?? []).join("+")}:${
  (a.effects ?? []).join("+")}`).join(",")}|${(shape?.effects ?? []).map(e => `${e.id}:${e.name ?? ""}:${(e.tags ?? []).join("+")}`).join(",")}`;

/** Whether an activity or an effect shows every word: each one is among its tags or is its name. */
const shows = (x, words) => words.every(w => (x.tags ?? []).includes(w) || (selectorName(x.name) === w));

/** One out of a pool: the n-th match with a rank, else the only match. */
function pick(pool, words, rank) {
  const hits = pool.filter(x => shows(x, words));
  if ( rank !== null ) return hits[rank - 1] ? { found: hits[rank - 1] } : { reason: "none" };
  if ( hits.length === 1 ) return { found: hits[0] };
  return { reason: hits.length ? "several" : "none" };
}

/**
 * What a selector designates on an item, and why not when it designates nothing.
 * @param {string} selector
 * @param {ItemShape} shape
 * @returns {{id: string|null, reason: null|"none"|"several"|"invalid"}}
 */
export function locateSelector(selector, shape) {
  const parsed = readSelector(selector);
  if ( !parsed ) return { id: null, reason: "invalid" };
  const activities = shape?.activities ?? [];
  const effects = shape?.effects ?? [];
  if ( parsed.head === "effect" ) {
    const { found, reason } = pick(effects, parsed.words, parsed.rank);
    return { id: found?.id ?? null, reason: found ? null : reason };
  }
  const pool = activities.filter(a => (parsed.head === "any") || (a.type === parsed.head));
  const { found: activity, reason } = pick(pool, parsed.words, parsed.rank);
  if ( !activity ) return { id: null, reason };
  if ( !parsed.effect ) return { id: activity.id, reason: null };
  const applied = new Set(activity.effects ?? []);
  const { found, reason: why } = pick(effects.filter(e => applied.has(e.id)), parsed.effect.words, parsed.effect.rank);
  return { id: found?.id ?? null, reason: found ? null : why };
}

/**
 * The id a selector designates on an item, or null (nothing matches, or several do and no rank was given).
 * @param {string} selector
 * @param {ItemShape} shape
 * @returns {string|null}
 */
export const resolveSelector = (selector, shape) => locateSelector(selector, shape).id;

/** A deep copy of `value` with every selector replaced; the ones that find nothing are pushed to `missing` (and left as written). */
function walk(value, shape, missing, found) {
  if ( typeof value === "string" ) {
    if ( !isSelector(value) ) return value;
    const { id, reason } = locateSelector(value, shape);
    if ( id ) found.push({ selector: value, id });
    else missing.push({ selector: value, reason });
    return id ?? value;
  }
  if ( Array.isArray(value) ) return value.map(v => walk(v, shape, missing, found));
  if ( !isObject(value) ) return value;
  return walkMap(value, shape, missing, null, found);
}

/**
 * An object whose keys may be selectors. A written id wins over a selector that resolves to the same id (it is the more precise
 * of the two); of two selectors resolving to the same id, the one written last wins. `dropped`: when given, a key that finds
 * nothing is left out and pushed there, instead of counting as missing.
 */
function walkMap(map, shape, missing, dropped, found) {
  const out = {};
  const literal = new Set(Object.keys(map).filter(k => !isSelector(k)));
  for ( const [key, value] of Object.entries(map) ) {
    let to = key;
    if ( isSelector(key) ) {
      const { id, reason } = locateSelector(key, shape);
      to = id;
      if ( !to ) {
        if ( dropped ) { dropped.push({ selector: key, reason }); continue; }
        missing.push({ selector: key, reason });
        to = key;
      }
      else {
        found.push({ selector: key, id });
        if ( literal.has(to) ) continue;
      }
    }
    out[to] = walk(value, shape, missing, found);
  }
  return out;
}

/**
 * An entry with its selectors turned into the ids of one item.
 * @param {object|null} entry
 * @param {ItemShape} shape
 * @returns {{entry: object|null, unresolved: Array<{key: string, selector: string, reason: string}>,
 *   resolved: Array<{key: string, selector: string, id: string}>}}
 *   `entry`: a copy, minus what cited a selector that resolves to nothing (null when nothing is left). `unresolved`: each of those,
 *   with the entry key it was written under and why (`none`: nothing matches; `several`: more than one, and no rank). `resolved`: the
 *   selectors of what was kept, with the id each one designates on this item.
 */
export function resolveEntry(entry, shape) {
  if ( !isObject(entry) ) return { entry: entry ?? null, unresolved: [], resolved: [] };
  const out = {};
  const unresolved = [];
  const resolved = [];
  const once = (list, key, items, field) => {
    const seen = new Set();
    for ( const item of items ) {
      if ( seen.has(item.selector) ) continue;
      seen.add(item.selector);
      list.push({ key, selector: item.selector, [field]: item[field] });
    }
  };
  const report = (key, missing) => once(unresolved, key, missing, "reason");
  const keep = (key, found) => once(resolved, key, found, "id");
  for ( const [key, value] of Object.entries(entry) ) {
    // §597: the fallbacks are applied after this, by applyRoles (core/content/roles.mjs), on what this leaves.
    if ( key === "roles" ) { out[key] = value; continue; }
    if ( key === "triggers" ) {
      const kept = [];
      for ( const declaration of (Array.isArray(value) ? value : [value]) ) {
        const missing = [];
        const found = [];
        const value = walk(declaration, shape, missing, found);
        if ( missing.length ) report(key, missing);
        else { kept.push(value); keep(key, found); }
      }
      if ( kept.length ) out[key] = kept;
      continue;
    }
    const missing = [];
    const dropped = [];
    const found = [];
    const result = isObject(value) ? walkMap(value, shape, missing, dropped, found) : walk(value, shape, missing, found);
    report(key, [...dropped, ...missing]);
    if ( missing.length ) continue;
    if ( dropped.length && !Object.keys(result).length ) continue;
    out[key] = result;
    keep(key, found);
  }
  return { entry: Object.keys(out).length ? out : null, unresolved, resolved };
}
