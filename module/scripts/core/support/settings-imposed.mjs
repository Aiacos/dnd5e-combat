/**
 * Settings the GM imposes on players (study `tri-demandes/FICHE-REGLAGES-IMPOSES-2026-12-21.md`, mechanism A; spec `SETTINGS.md` §4).
 * A hidden world setting maps « module.key » → the value the players get. On a player's client the imposed value becomes the
 * setting's DEFAULT; the value the player had stored is kept aside (a hidden client memory) before the stored one is cleared, and
 * comes back when the imposition is lifted. Nothing of Foundry is replaced. A GM's client (GM and assistant GM) is never affected.
 *
 * Pure: no dependency on Foundry. The runtime (runtime/support/settings-imposed.mjs) reads the settings and applies this plan.
 */

/** The Core's own settings a GM may impose (step 1): the mouse gestures and the ammunition question. All client scope. */
export const IMPOSABLE_KEYS = Object.freeze(["clickToMove", "clickToAttack", "targetingMode", "ammoPrompt"]);

/**
 * The imposed values a client may use: only the allowed ids, only a plain value (string, number, boolean). Anything else is dropped,
 * so a hand-edited world setting cannot reach another setting.
 * @param {unknown} raw       The world setting's value.
 * @param {Iterable<string>} allowed   « module.key » ids that may be imposed.
 * @returns {Record<string, string|number|boolean>}
 */
export function cleanImposed(raw, allowed) {
  const ok = new Set(allowed);
  const clean = {};
  if ( !raw || (typeof raw !== "object") || Array.isArray(raw) ) return clean;
  for ( const [id, value] of Object.entries(raw) ) {
    if ( ok.has(id) && ["string", "number", "boolean"].includes(typeof value) ) clean[id] = value;
  }
  return clean;
}

/** What a client applies: nothing for a GM or an assistant GM, the cleaned map for a player. */
export function effectiveImposed(imposed, { isGM }) {
  return isGM ? {} : { ...imposed };
}

/**
 * The default order of one setting (SET-40): the imposed value, then the level's value, then the
 * declared default. `levelValue` is what `defaultAt` gave (it already falls back to the declared default).
 */
export function resolveDefault(id, { imposed, levelValue }) {
  return Object.hasOwn(imposed, id) ? imposed[id] : levelValue;
}

/**
 * What to do on a player's client so that its stored values and its kept-aside memory match the imposed map.
 * - an imposed setting with a stored value: the stored value goes aside (a newer choice replaces an older one kept aside), then the
 *   stored value is cleared (`toAside`, in that order);
 * - a setting no longer imposed with a value aside: the value is stored again and leaves the memory (`toRestore`); when something is
 *   stored already (the previous run stopped between its two writes) the stored value is kept and only the memory is cleaned.
 * @param {{imposed: Record<string, *>, aside: Record<string, *>, stored: Record<string, *>}} state
 *   `stored`: the stored value of every imposable setting that has one (a setting with none has no key).
 * @returns {{toAside: Array<{id: string, value: *}>, toRestore: Array<{id: string, value: *, write: boolean}>}}
 */
export function planSync({ imposed, aside, stored }) {
  const toAside = [];
  const toRestore = [];
  for ( const id of Object.keys(imposed) ) {
    if ( Object.hasOwn(stored, id) ) toAside.push({ id, value: stored[id] });
  }
  for ( const id of Object.keys(aside) ) {
    if ( Object.hasOwn(imposed, id) ) continue;
    toRestore.push({ id, value: aside[id], write: !Object.hasOwn(stored, id) });
  }
  return { toAside, toRestore };
}

/** The memory after the plan: the new values aside added, the restored ones removed. */
export function nextAside(aside, plan) {
  const next = { ...aside };
  for ( const { id, value } of plan.toAside ) next[id] = value;
  for ( const { id } of plan.toRestore ) delete next[id];
  return next;
}

/**
 * What a change of the imposed map means for the player's notice: the settings newly imposed or given another value, and the ones
 * set free. `before` null (first run of a session) gives nothing.
 */
export function describeChange(before, after) {
  if ( !before ) return { set: [], lifted: [] };
  const set = Object.keys(after).filter(id => !Object.hasOwn(before, id) || before[id] !== after[id]);
  const lifted = Object.keys(before).filter(id => !Object.hasOwn(after, id));
  return { set, lifted };
}

/**
 * The GM's draft after one row of the « Players » tab changed. `value` is the value for the players (kept in the draft while the
 * switch is off is not needed: an off row has no entry).
 * @param {Record<string, *>} draft
 * @param {string} id
 * @param {{on?: boolean, value?: *}} change
 */
export function editDraft(draft, id, { on, value }) {
  const next = { ...draft };
  if ( on === false ) { delete next[id]; return next; }
  if ( value !== undefined ) next[id] = value;
  return next;
}

/**
 * Step 2 (SET-35): which of the keys a module lists in `registerWindow({ imposable })` may be imposed. A key must be a plain key of
 * the module's own settings (no « module. » prefix), registered, of client scope, shown in the module's window and not GM-only.
 * Anything else is refused, with the reason, and the rest still applies. The Core names no module.
 * @param {unknown} keys
 * @param {(key: string) => ({scope?: string}|null)} describe   The module's registered setting, or null.
 * @param {{shown?: Iterable<string>, gmOnly?: Iterable<string>}} where   The window's keys, and the module's GM-only ones.
 * @returns {{ok: string[], refused: Array<{key: unknown, reason: "list"|"key"|"unknown"|"scope"|"hidden"|"gm"}>}}
 */
export function checkImposable(keys, describe, { shown = [], gmOnly = [] } = {}) {
  if ( keys === undefined ) return { ok: [], refused: [] };
  if ( !Array.isArray(keys) ) return { ok: [], refused: [{ key: keys, reason: "list" }] };
  const inWindow = new Set(shown);
  const gm = new Set(gmOnly);
  const ok = [];
  const refused = [];
  for ( const key of new Set(keys) ) {
    const fail = reason => refused.push({ key, reason });
    if ( (typeof key !== "string") || !key || key.includes(".") ) fail("key");
    else if ( !describe(key) ) fail("unknown");
    else if ( describe(key).scope !== "client" ) fail("scope");
    else if ( !inWindow.has(key) ) fail("hidden");
    else if ( gm.has(key) ) fail("gm");
    else ok.push(key);
  }
  return { ok, refused };
}

/** #455: two former personal settings a GM could impose, now decided by the automatic roll table alone. */
const RETIRED = Object.freeze({ dialog: "quickRolls", mouse: "fastAttack" });

/**
 * A world's map that still imposes a retired setting: the map without it, and what the « Players » switch of the table's attack row
 * becomes, so the players keep what the GM had chosen for them (« Rolls without dialog » imposed off: the attack window opens). The mouse
 * setting decided nothing by itself. Null when there is nothing to retire.
 * @param {Record<string, *>} raw
 * @param {string} ns   The Core's id.
 * @returns {{map: Record<string, *>, attackPlayers: boolean|null}|null}
 */
export function retireImposed(raw, ns) {
  const ids = Object.values(RETIRED).map(key => `${ns}.${key}`).filter(id => Object.hasOwn(raw ?? {}, id));
  if ( !ids.length ) return null;
  const map = Object.fromEntries(Object.entries(raw).filter(([id]) => !ids.includes(id)));
  const dialog = raw[`${ns}.${RETIRED.dialog}`];
  return { map, attackPlayers: (typeof dialog === "boolean") ? dialog : null };
}

/** The namespace and the key of a « module.key » id (a module id holds no dot). */
export function splitId(id) {
  const at = String(id).indexOf(".");
  return [id.slice(0, at), id.slice(at + 1)];
}

/**
 * The world's map to write when the GM saves the « Players » tab: the new map for the ids that may be imposed now, and what the
 * stored map held for an id that may not (a neighbour that is off for this session keeps its imposition).
 * @param {Record<string, *>} raw      The stored map.
 * @param {Record<string, *>} map      The GM's draft.
 * @param {Iterable<string>} allowed   « module.key » ids that may be imposed now.
 */
export function mergeWorldMap(raw, map, allowed) {
  const now = new Set(allowed);
  const away = cleanImposed(raw, Object.keys(raw ?? {}).filter(id => !now.has(id)));
  return { ...away, ...cleanImposed(map, now) };
}
