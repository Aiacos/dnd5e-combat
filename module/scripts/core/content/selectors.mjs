/**
 * Role selectors: citing an activity or an effect of an item by what it is instead of by its 16-character document id. Pure, no
 * dependency on Foundry.
 *
 * A rule written for the ids of one compendium finds nothing on the same spell brought by another tool (an importer, a homebrew
 * copy): the identifier matches, the ids do not. Wherever an entry accepts an activity id or an effect id, it also accepts a
 * selector:
 *
 *   @save            the first save activity of the item          @save:2        its second save activity
 *   @attack          the first attack activity                    @any:3         its third activity, whatever the type
 *   @effect          the first effect of the item                 @effect:2      its second effect
 *   @save:on-fail    the save activity named "On Fail"            @effect:prone  the effect named "Prone"
 *
 * The head is a dnd5e activity type (`SELECTOR_TYPES`), `any` (every activity) or `effect`. The argument is a rank (from 1, in the
 * order the sheet shows: `sort`, then the order of the data) or the name in kebab-case; without one: the first.
 *
 * Selectors are turned into the item's real ids in ONE place, when an entry is read for an item (adapter/content.mjs): everything
 * downstream keeps reading ids. A selector that finds nothing on the item drops the rule that cites it (never half a rule) and is
 * reported (`unresolved`):
 *  - in `triggers`: the declaration that cites it;
 *  - as a direct key of a map (`usageLimits`, `ranges`, `effectChanges`…): that pair only;
 *  - anywhere else: the whole entry key.
 * A string that is exactly a selector is read as one wherever it stands in an entry.
 */

import { isObject } from "./shared.mjs";

/** The dnd5e activity types a selector can name (dnd5e 6.0, `CONFIG.DND5E.activityTypes`). */
export const SELECTOR_TYPES = Object.freeze(["attack", "cast", "check", "damage", "enchant", "forward", "heal", "order", "save", "summon",
  "transform", "utility"]);

/** The heads of a selector: an activity type, `any` (an activity of any type), `effect` (an effect of the item). */
export const SELECTOR_HEADS = Object.freeze([...SELECTOR_TYPES, "any", "effect"]);

const SELECTOR = new RegExp(`^@(${SELECTOR_HEADS.join("|")})(?::([1-9][0-9]*|[a-z][a-z0-9]*(?:-[a-z0-9]+)*))?$`);

/** Whether a value is a well-formed selector. A malformed one (`@save:0`, `@spell`, `@save:`) is neither a selector nor an id. */
export const isSelector = v => (typeof v === "string") && (v.charCodeAt(0) === 64) && SELECTOR.test(v);

/**
 * @param {string} selector
 * @returns {{head: string, rank: number|null, name: string|null}|null}  null when it is not a selector.
 */
export function parseSelector(selector) {
  const m = (typeof selector === "string") ? selector.match(SELECTOR) : null;
  if ( !m ) return null;
  const arg = m[2] ?? null;
  const rank = (arg === null) ? 1 : (/^[0-9]+$/.test(arg) ? Number(arg) : null);
  return { head: m[1], rank, name: (rank === null) ? arg : null };
}

/** A name in kebab-case, accents dropped: how a selector cites the name of an activity or an effect. */
export const selectorName = name => String(name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Whether a value (an entry, a table of entries) cites a selector anywhere, as a value or as an object key. */
export function hasSelectors(value) {
  if ( typeof value === "string" ) return isSelector(value);
  if ( Array.isArray(value) ) return value.some(hasSelectors);
  if ( !isObject(value) ) return false;
  for ( const key in value ) if ( isSelector(key) || hasSelectors(value[key]) ) return true;
  return false;
}

/**
 * What a selector resolves against: the activities and the effects of one item, in the order the sheet shows them.
 * @typedef {{activities: Array<{id: string, type: string, name?: string}>, effects: Array<{id: string, name?: string}>}} ItemShape
 */

/** A text that changes whenever a selector could resolve differently: the cache key of a resolution. */
export const shapeSignature = shape => `${(shape?.activities ?? []).map(a => `${a.id}:${a.type}:${a.name ?? ""}`).join(",")}|${
  (shape?.effects ?? []).map(e => `${e.id}:${e.name ?? ""}`).join(",")}`;

/**
 * The id a selector designates on an item, or null.
 * @param {string} selector
 * @param {ItemShape} shape
 * @returns {string|null}
 */
export function resolveSelector(selector, shape) {
  const parsed = parseSelector(selector);
  if ( !parsed ) return null;
  const pool = (parsed.head === "effect") ? (shape?.effects ?? [])
    : (shape?.activities ?? []).filter(a => (parsed.head === "any") || (a.type === parsed.head));
  const found = (parsed.rank !== null) ? pool[parsed.rank - 1] : pool.find(x => selectorName(x.name) === parsed.name);
  return found?.id ?? null;
}

/** A deep copy of `value` with every selector replaced; the ones that find nothing are pushed to `missing` (and left as written). */
function walk(value, shape, missing) {
  if ( typeof value === "string" ) {
    if ( !isSelector(value) ) return value;
    const id = resolveSelector(value, shape);
    if ( !id ) missing.push(value);
    return id ?? value;
  }
  if ( Array.isArray(value) ) return value.map(v => walk(v, shape, missing));
  if ( !isObject(value) ) return value;
  return walkMap(value, shape, missing, null);
}

/**
 * An object whose keys may be selectors. A written id wins over a selector that resolves to the same id (it is the more precise
 * of the two); of two selectors resolving to the same id, the one written last wins. `dropped`: when given, a key that finds
 * nothing is left out and pushed there, instead of counting as missing.
 */
function walkMap(map, shape, missing, dropped) {
  const out = {};
  const literal = new Set(Object.keys(map).filter(k => !isSelector(k)));
  for ( const [key, value] of Object.entries(map) ) {
    let to = key;
    if ( isSelector(key) ) {
      to = resolveSelector(key, shape);
      if ( !to ) {
        if ( dropped ) { dropped.push(key); continue; }
        missing.push(key);
        to = key;
      }
      else if ( literal.has(to) ) continue;
    }
    out[to] = walk(value, shape, missing);
  }
  return out;
}

/**
 * An entry with its selectors turned into the ids of one item.
 * @param {object|null} entry
 * @param {ItemShape} shape
 * @returns {{entry: object|null, unresolved: Array<{key: string, selector: string}>}}
 *   `entry`: a copy, minus what cited a selector that finds nothing (null when nothing is left). `unresolved`: each of those, with
 *   the entry key it was written under.
 */
export function resolveEntry(entry, shape) {
  if ( !isObject(entry) ) return { entry: entry ?? null, unresolved: [] };
  const out = {};
  const unresolved = [];
  const report = (key, selectors) => { for ( const selector of new Set(selectors) ) unresolved.push({ key, selector }); };
  for ( const [key, value] of Object.entries(entry) ) {
    if ( key === "triggers" ) {
      const kept = [];
      for ( const declaration of (Array.isArray(value) ? value : [value]) ) {
        const missing = [];
        const resolved = walk(declaration, shape, missing);
        if ( missing.length ) report(key, missing);
        else kept.push(resolved);
      }
      if ( kept.length ) out[key] = kept;
      continue;
    }
    const missing = [];
    const dropped = [];
    const resolved = isObject(value) ? walkMap(value, shape, missing, dropped) : walk(value, shape, missing);
    report(key, [...dropped, ...missing]);
    if ( missing.length ) continue;
    if ( dropped.length && !Object.keys(resolved).length ) continue;
    out[key] = resolved;
  }
  return { entry: Object.keys(out).length ? out : null, unresolved };
}
