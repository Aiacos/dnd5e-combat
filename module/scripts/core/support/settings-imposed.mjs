/**
 * Settings the GM imposes on players (study `tri-demandes/FICHE-REGLAGES-IMPOSES-2026-12-21.md`, mechanism A; spec `SETTINGS.md` §4).
 * A hidden world setting maps « module.key » → the value the players get. On a player's client the imposed value becomes the
 * setting's DEFAULT; the value the player had stored is kept aside (a hidden client memory) before the stored one is cleared, and
 * comes back when the imposition is lifted. Nothing of Foundry is replaced. A GM's client (GM and assistant GM) is never affected.
 *
 * Pure: no dependency on Foundry. The runtime (runtime/support/settings-imposed.mjs) reads the settings and applies this plan.
 */

/** The Core's own settings a GM may impose (step 1): the mouse gestures and the way rolls are asked. All client scope. */
export const IMPOSABLE_KEYS = Object.freeze(["clickToMove", "clickToAttack", "quickRolls", "fastAttack", "targetingMode", "ammoPrompt"]);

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
 * The default order of one setting (SET-40): the imposed value, then the level's or the automatic roll table's value, then the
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
