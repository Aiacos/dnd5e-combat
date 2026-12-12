/**
 * Statuses declared by other modules (§625), written into dnd5e and Foundry. The rules are in core/effects/statuses.mjs.
 *
 * Checked in dnd5e 6.1.2 and Foundry 14.371:
 *  - dnd5e builds `CONFIG.statusEffects` once, at `i18nInit`, from `CONFIG.DND5E.statusEffects`, `conditionTypes` and the
 *    encumbrance effects (dnd5e.mjs `_configureStatusEffects`), giving each `_id = staticID("dnd5e" + id)`. Before that moment,
 *    writing into `CONFIG.DND5E` is enough (what adapter/effects/conditions.mjs `registerTurnStatuses` does for the engine's own).
 *  - After it, `CONFIG.statusEffects` is a list that takes `CONFIG.statusEffects[id] = {…}` and `delete CONFIG.statusEffects[id]`
 *    at any time (client/config.mjs, the `statusEffects` proxy); the token HUD reads it at each opening
 *    (applications/hud/token-hud.mjs `_getStatusEffectChoices`). The entry needs its static `_id` itself: Foundry refuses a status
 *    with implied statuses and no `_id` (client/documents/active-effect.mjs `fromStatusEffect`).
 *  - `CONFIG.DND5E.conditionEffects` holds sets of status ids read live (`Actor5e#hasConditionEffect`): joining one is adding the id.
 *  - A sheet's condition list and the condition immunities read `CONFIG.DND5E.conditionTypes` live.
 */

import { placementOf, configOf, staticIdOf } from "../../core/effects/statuses.mjs";

/** The ids this module wrote, with what was written: `id → normalized status`. */
const WRITTEN = new Map();

/** Has dnd5e built `CONFIG.statusEffects` yet (`i18nInit` passed)? Until then only `CONFIG.DND5E` is written. */
let built = false;

/** To call once dnd5e has built its list (`i18nInit`): from now on a status is also written into `CONFIG.statusEffects`. */
export function statusListBuilt() {
  built = true;
  // A status written before, that dnd5e's build did not take (it never happens with dnd5e 6.1; kept for a later layout).
  for ( const [id, status] of WRITTEN ) if ( !CONFIG.statusEffects.some(s => s.id === id) ) writeFoundry(status);
}

/**
 * The statuses dnd5e puts on creatures by itself without listing them anywhere a status is chosen: "bloodied" (its effect is
 * created from `CONFIG.DND5E.bloodied`, `Actor5e#updateBloodied`).
 */
const SYSTEM_ONLY = Object.freeze(["bloodied"]);

/** Is this id a status of dnd5e, of Foundry or of the engine — anything this file did not write itself? */
export function isReservedStatus(id) {
  if ( WRITTEN.has(id) ) return false;
  const dnd5e = CONFIG.DND5E ?? {};
  return (id in (dnd5e.conditionTypes ?? {})) || (id in (dnd5e.statusEffects ?? {})) || (id in (dnd5e.encumbrance?.effects ?? {}))
    || SYSTEM_ONLY.some(key => (key === id) && (key in dnd5e)) || CONFIG.statusEffects.some(s => s.id === id);
}

/** Does a status with this id exist right now (to imply it, or to apply it beside another)? */
export const isKnownStatus = id => WRITTEN.has(id) || isReservedStatus(id);

/** The effect ids taken by the statuses this file did not write (to refuse an id that would collide with one). */
export function reservedStaticIds() {
  const out = new Set();
  for ( const status of CONFIG.statusEffects ) if ( status?._id && !WRITTEN.has(status.id) ) out.add(status._id);
  const dnd5e = CONFIG.DND5E ?? {};
  for ( const table of [dnd5e.conditionTypes, dnd5e.statusEffects, dnd5e.encumbrance?.effects] ) {
    for ( const id of Object.keys(table ?? {}) ) if ( !WRITTEN.has(id) ) out.add(staticIdOf(id));
  }
  for ( const id of SYSTEM_ONLY ) if ( (id in dnd5e) && !WRITTEN.has(id) ) out.add(staticIdOf(id));
  return out;
}

/** The keys of dnd5e's `conditionEffects` a status can join ("noMovement", "attackDisadvantage"…). */
export const conditionEffectKeys = () => Object.keys(CONFIG.DND5E?.conditionEffects ?? {});

function writeFoundry(status) {
  const data = configOf(status);
  CONFIG.statusEffects[status.id] = { id: status.id, ...foundry.utils.deepClone(data), _id: staticIdOf(status.id), order: data.order ?? Infinity };
}

/** Writes one (normalized, valid) status into dnd5e, and into Foundry's list once it is built. */
export function writeStatus(status) {
  if ( WRITTEN.has(status.id) ) eraseStatus(status.id);
  CONFIG.DND5E[placementOf(status)][status.id] = configOf(status);
  for ( const key of status.effects ) CONFIG.DND5E.conditionEffects[key]?.add(status.id);
  WRITTEN.set(status.id, status);
  if ( built ) writeFoundry(status);
}

/** Removes a status this file wrote. An effect already on a creature stays (an ordinary ActiveEffect). */
export function eraseStatus(id) {
  if ( !WRITTEN.has(id) ) return false;
  delete CONFIG.DND5E.conditionTypes[id];
  delete CONFIG.DND5E.statusEffects[id];
  for ( const set of Object.values(CONFIG.DND5E.conditionEffects ?? {}) ) set?.delete?.(id);
  if ( built ) delete CONFIG.statusEffects[id];
  WRITTEN.delete(id);
  return true;
}

/**
 * After a change made in play: the actors that carry one of these statuses are prepared again (their speed, their roll modes are
 * derived from `conditionEffects` when their data is prepared), and their open sheets redrawn.
 */
export function refreshBearers(ids) {
  if ( !ids.length || !game.actors ) return 0;
  const actors = new Set(game.actors);
  for ( const token of canvas?.scene?.tokens ?? [] ) if ( token.actor ) actors.add(token.actor);
  let count = 0;
  for ( const actor of actors ) {
    if ( !ids.some(id => actor.statuses?.has(id)) ) continue;
    actor.reset();
    actor.render(false);
    count++;
  }
  return count;
}

/** The actors' own effects (world actors, and what unlinked tokens add) — for the world diagnostic. */
export function actorEffectHolders() {
  const out = [];
  for ( const actor of game.actors ) out.push({ actor, effects: Array.from(actor.effects) });
  for ( const scene of game.scenes ) for ( const token of scene.tokens ) {
    if ( token.actorLink || !token.actor ) continue;
    const own = new Set((token._source?.delta?.effects ?? []).map(e => e._id));
    const effects = Array.from(token.actor.effects).filter(e => own.has(e.id));
    if ( effects.length ) out.push({ actor: token.actor, token, effects });
  }
  return out;
}
