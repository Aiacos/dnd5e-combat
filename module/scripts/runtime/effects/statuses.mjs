/**
 * Statuses declared by other modules (§625) — the public `api.statuses`, modelled on `api.content.register`:
 *
 *   Hooks.once("dnd5e-combat.registerStatuses", register => register("my-module", [definition, …]));
 *   game.modules.get("dnd5e-combat")?.api?.statuses.register("my-module", [definition, …]);
 *
 * The hook is called once, at the engine's `init` — listen to it from the top of your script, not from your own `init`, which may
 * run later: dnd5e then builds the statuses itself with its own. The direct call works at any time, in play too: the status is on
 * the token HUD at its next opening, without a reload. Registering a source again replaces what it declared; `unregister(source)`
 * removes it. An effect already on a creature stays (it is an ordinary ActiveEffect): the world diagnostic lists those left behind.
 *
 * A definition (core/effects/statuses.mjs): `{ id, name, img?, description?, kind?: "condition" | "marker", hud?, order?, statuses?,
 * riders?, changes?, effects?, exclusiveGroup?, immunity? }`. Each is validated; a wrong one is left out and said in the console,
 * the others are taken. An id of dnd5e, of Foundry or of the engine is refused. Two sources declaring one id: the one registered
 * last wins (`shadowed` says so). Local to each client: a module registers on every client (from a world setting's `onChange`).
 *
 * A status that "counts as" another (`statuses: ["restrained"]`) puts that id in `actor.statuses`: every rule of dnd5e and of the
 * engine that reads it applies, with nothing more to declare.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STATUS_KINDS, normalizeStatus, validateStatus, mergeStatuses, diffStatuses, placementOf, staticIdOf } from "../../core/effects/statuses.mjs";
import { writeStatus, eraseStatus, isReservedStatus, isKnownStatus, reservedStaticIds, conditionEffectKeys, statusListBuilt,
  refreshBearers } from "../../adapter/effects/statuses.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** The hook by which the engine asks other modules for their statuses (at its `init`). */
export const REGISTER_STATUSES_HOOK = `${MODULE_ID}.registerStatuses`;

/** `source → normalized definitions`, in registration order (a Map keeps the place of a source registered again). */
const REGISTERED = new Map();

/** The statuses in force, as last written. */
let inForce = new Map();
let owners = new Map();

/** Applies the registry: removes what left or changed, writes what is new or changed. */
function rebuild() {
  const merged = mergeStatuses(Array.from(REGISTERED));
  const { remove, write } = diffStatuses(inForce, merged.statuses);
  for ( const id of remove ) eraseStatus(id);
  for ( const id of write ) writeStatus(merged.statuses.get(id));
  inForce = merged.statuses;
  owners = merged.owners;
  if ( game.ready ) refreshBearers([...new Set([...remove, ...write])]);
  return merged;
}

/** The validation context for the definitions of `source`: its own previous ids are free again, the others' are known. */
function contextFor(source, batchIds) {
  const mine = new Set((REGISTERED.get(source) ?? []).map(s => s.id));
  const others = new Set();
  for ( const [other, list] of REGISTERED ) if ( other !== source ) for ( const s of list ) others.add(s.id);
  const taken = new Map(Array.from(reservedStaticIds(), id => [id, null]));
  for ( const id of others ) taken.set(staticIdOf(id), id);
  return {
    reserved: id => !mine.has(id) && !others.has(id) && isReservedStatus(id),
    known: id => batchIds.has(id) || others.has(id) || (!mine.has(id) && isKnownStatus(id)),
    // Another status with the same effect id — except the same id declared by another source (the last registered wins).
    collides: id => taken.has(staticIdOf(id)) && (taken.get(staticIdOf(id)) !== id),
    effectKeys: conditionEffectKeys()
  };
}

const asList = definitions => Array.isArray(definitions) ? definitions
  : Object.entries(definitions).map(([id, d]) => ({ ...d, id: d?.id ?? id }));

/**
 * Registers the statuses of a module (see the file header). Registering a source again replaces what it declared.
 * @param {string} source                              The id of the module that brings them.
 * @param {object[]|Record<string, object>} definitions  A list of definitions, or `{ id: definition }`.
 * @returns {{source: string, accepted: string[], rejected: Record<string, string[]>,
 *   shadowed: Array<{id: string, source: string, by: string}>}}
 */
export function registerStatuses(source, definitions) {
  if ( (typeof source !== "string") || !source ) throw new Error(`${MODULE_ID} | statuses.register: the source module id is required`);
  if ( !definitions || (typeof definitions !== "object") ) {
    throw new Error(`${MODULE_ID} | statuses.register(${source}): a list of definitions, or an object { id: definition }`);
  }
  const list = asList(definitions);
  const batchIds = new Set(list.map(d => d?.id).filter(id => typeof id === "string"));
  const context = contextFor(source, batchIds);
  const accepted = [];
  const rejected = {};
  const seenStatic = new Map();
  list.forEach((definition, i) => {
    const key = (typeof definition?.id === "string") ? definition.id : `#${i}`;
    const errors = validateStatus(definition, context);
    if ( !errors.length && accepted.some(s => s.id === definition.id) ) errors.push(`id: "${definition.id}" is declared twice`);
    if ( !errors.length && seenStatic.has(staticIdOf(definition.id)) ) {
      errors.push(`id: "${definition.id}" shares its first 11 characters with "${seenStatic.get(staticIdOf(definition.id))}"`);
    }
    if ( errors.length ) { rejected[key] = errors; return; }
    seenStatic.set(staticIdOf(definition.id), definition.id);
    accepted.push(normalizeStatus(definition));
  });
  // A status that cites a rejected one of the same batch falls with it.
  for ( let changed = true; changed; ) {
    changed = false;
    for ( const status of [...accepted] ) {
      const missing = [...status.statuses, ...status.riders]
        .find(id => batchIds.has(id) && !accepted.some(s => s.id === id) && !isKnownOutside(id, source));
      if ( !missing ) continue;
      accepted.splice(accepted.indexOf(status), 1);
      rejected[status.id] = [`cites "${missing}", which was rejected`];
      changed = true;
    }
  }
  REGISTERED.set(source, Object.freeze(accepted));
  const merged = rebuild();
  const shadowed = merged.shadowed.filter(s => (s.source === source) || (s.by === source));
  if ( Object.keys(rejected).length ) console.error(`${MODULE_ID} | statuses from ${source}: definitions rejected`, rejected);
  if ( shadowed.length ) console.warn(`${MODULE_ID} | statuses from ${source}: ids declared by two sources (the last registered wins)`, shadowed);
  log(`statuses: ${accepted.length} registered by ${source}`);
  return { source, accepted: accepted.map(s => s.id), rejected, shadowed };
}

/** Does this id exist outside the batch of `source` (another source, dnd5e, the engine)? */
function isKnownOutside(id, source) {
  for ( const [other, list] of REGISTERED ) if ( (other !== source) && list.some(s => s.id === id) ) return true;
  return isReservedStatus(id);
}

/** Removes what a module declared. @returns {boolean} Whether it had registered anything. */
export function unregisterStatuses(source) {
  const had = REGISTERED.delete(source);
  if ( had ) rebuild();
  return had;
}

/**
 * The declared statuses, in registration order: each definition with its `source`, where dnd5e holds it (`placement`), its effect
 * id (`effectId`), and `inForce` (false: another source registered the same id later).
 */
export function listStatuses() {
  const out = [];
  for ( const [source, list] of REGISTERED ) {
    for ( const status of list ) {
      out.push({ ...foundry.utils.deepClone(status), source, placement: placementOf(status), effectId: staticIdOf(status.id),
        inForce: owners.get(status.id) === source });
    }
  }
  return out;
}

/** Exposed as `game.modules.get("dnd5e-combat").api.statuses`. */
export const statusesApi = Object.freeze({
  /** The kinds of a declared status: "condition" (sheet, immunities, HUD) or "marker" (HUD). */
  kinds: STATUS_KINDS,
  /** `register(source, definitions)`: declares the statuses of a module (see runtime/effects/statuses.mjs). */
  register: registerStatuses,
  /** `unregister(source)`: removes what a module declared. */
  unregister: unregisterStatuses,
  /** `list()`: every declared status, with its source and whether it is in force. */
  list: listStatuses,
  /**
   * `validate(definition, { source?, beside? })`: the errors of a definition (`string[]`, empty = valid), as `register` would judge
   * it now — for `source`, whose own ids are not held against it; `beside`: the ids declared in the same call (it may cite them).
   * Changes nothing.
   */
  validate: (definition, { source="", beside=[] }={}) => validateStatus(definition, contextFor(source, new Set(beside))),
  /** `effects()`: the keys of dnd5e's `conditionEffects` a status may join ("noMovement", "halfMovement", "attackDisadvantage"…). */
  effects: conditionEffectKeys,
  /** `isReserved(id)`: is this id a status of dnd5e, of Foundry or of the engine (never one a module declared here)? */
  isReserved: isReservedStatus,
  /** `effectId(id)`: the id of the effect a status creates on a creature (dnd5e's static id). */
  effectId: staticIdOf
});

export function registerStatusesApi() {
  // dnd5e's own `i18nInit` listener was registered before any module's: when this one runs, its list is built.
  route("i18nInit", statusListBuilt, { always: true, label: "statuses: dnd5e's list is built" });
  Hooks.callAll(REGISTER_STATUSES_HOOK, (source, definitions) => registerStatuses(source, definitions));
}
