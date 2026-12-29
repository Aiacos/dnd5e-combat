/**
 * Search (SPEC §16.49) read in Foundry: the hidden creatures the observer could find, and what decides for
 * each (core/vision/search.mjs). A creature is hidden as long as it bears the engine's Hide effect
 * (adapter/vision/hide.mjs), which keeps its Stealth total: the DC to find it.
 */

import { MODULE_ID } from "../../constants.mjs";
import { hardToPerceive } from "../damage/defenses.mjs";
import { LIGHT } from "../../core/vision/illumination.mjs";
import { hiddenEffectsOf, OUT_OF_ACTION } from "./hide.mjs";
import { canLocate, viewBetween, hasLineOfSight } from "./vision.mjs";
import { perceivedAt, perceivedOnToken, sensesToward, tokenPoint } from "./illumination.mjs";
import { committedPosition } from "../turn/turn.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { areEnemies } from "../table/factions.mjs";
import { outsideCone } from "./cone.mjs";

/** The DC to find this hidden actor (the highest of its Stealth effects), or null if it is not hidden. */
export function hiddenDcOf(actor) {
  const dcs = hiddenEffectsOf(actor).map(e => Number(e.getFlag(MODULE_ID, "hidden")?.dc)).filter(Number.isFinite);
  return dcs.length ? Math.max(...dcs) : null;
}

/**
 * The hidden creatures, hostile to the observer, on its scene, with what decides each one.
 * @param {TokenDocument} searcher
 * @returns {Array<{id: string, token: TokenDocument, dc: number, sensed: boolean, seeable: boolean, disadvantage: boolean}>}
 */
export function searchCandidates(searcher) {
  const scene = searcher?.parent;
  if ( !scene || !canvas?.ready ) return [];
  const out = [];
  for ( const token of scene.tokens ) {
    if ( (token === searcher) || token.hidden || !token.actor || isObjectToken(token) ) continue;
    if ( !areEnemies(searcher, token) ) continue;
    const dc = hiddenDcOf(token.actor);
    if ( dc === null ) continue;
    out.push({ id: token.uuid, token, dc, ...sightingOf(searcher, token) });
  }
  return out;
}

/**
 * What the observer perceives of a hidden creature: `sensed` (its senses perceive it despite Invisible, `canSee`),
 * `seeable` (not Blinded, line of sight, no fog or Darkness between the two that it does not pierce, perceived light other than
 * Darkness at the hiding point), `disadvantage` (area lightly obscured for it). Shared by Search and
 * Passive Perception (§16.49, §16.51).
 * @param {TokenDocument} observer
 * @param {TokenDocument} target
 * @returns {{sensed: boolean, seeable: boolean, disadvantage: boolean}}
 */
export function sightingOf(observer, target) {
  const sensed = canLocate(observer, target) === true;
  if ( sensed || observer.actor?.statuses?.has("blinded") ) return { sensed, seeable: false, disadvantage: false };
  const eye = observer.getVisionOrigin?.(committedPosition(observer)) ?? tokenPoint(observer);
  const { blocked: best, centre, lines } = viewBetween(observer, target);
  const senses = sensesToward(observer, tokenPoint(target));
  const throughDarkness = senses.devilsSight || senses.truesight;
  // Issue #42: through Darkness, the line of sight without its edges (adapter/vision/vision.mjs, `throughDarkness`) — otherwise
  // Devil's Sight and Truesight never spotted a creature hidden in Darkness.
  const lineFrom = (point, zone, end=null) => hasLineOfSight(point, target, observer.parent.levels?.get?.(observer.level), { end,
    throughDarkness: zone.darkness ? throughDarkness : zone.ownDarkness, externalRadius: observer.object?.externalRadius ?? 0 });
  if ( outsideCone(observer, target) ) return { sensed, seeable: false, disadvantage: false };   // §182: behind its back
  // Along the clear lines between corners of the two spaces: the best lit of the parts that show. Failing that, from its eyes, as what
  // covers them allows.
  let shown = null;
  for ( const line of lines ?? [] ) {
    if ( !lineFrom(line.eye ?? eye, best, line.end) ) continue;
    const light = line.end ? perceivedAt(observer, line.end) : perceivedOnToken(observer, target);
    if ( !light || (light.perceived === LIGHT.DARK) ) continue;
    shown = light;
    if ( !light.perceptionDisadvantage ) break;
  }
  if ( shown ) return { sensed, seeable: true, disadvantage: !!shown.perceptionDisadvantage };
  const blocked = lines ? centre : best;
  if ( !lineFrom(eye, blocked) ) return { sensed, seeable: false, disadvantage: false };
  const light = perceivedOnToken(observer, target);
  const seeable = !blocked.fog && (!blocked.darkness || throughDarkness) && !!light && (light.perceived !== LIGHT.DARK);
  return { sensed, seeable, disadvantage: seeable && light.perceptionDisadvantage };
}

/**
 * Passive Perception (§16.51): the enemies of the hidden creature, on its scene, able to act (not Incapacitated, not
 * Unconscious…, not defeated), not hidden by the GM, with their Passive Perception (`skills.prc.passive` of dnd5e) and what they
 * perceive of it.
 * @param {TokenDocument} hidden
 * @returns {Array<{token: TokenDocument, passive: number, sensed: boolean, seeable: boolean, disadvantage: boolean}>}
 */
export function passiveObservers(hidden) {
  const scene = hidden?.parent;
  if ( !scene || !canvas?.ready || (scene !== canvas.scene) ) return [];
  const defeated = CONFIG.specialStatusEffects.DEFEATED;
  const out = [];
  for ( const token of scene.tokens ) {
    const actor = token.actor;
    if ( (token === hidden) || token.hidden || !actor || isObjectToken(token) ) continue;
    if ( !areEnemies(hidden, token) ) continue;
    if ( OUT_OF_ACTION.some(s => actor.statuses.has(s)) || actor.statuses.has(defeated) ) continue;
    // O9g (§361): against a wearer of a Cloak of Elvenkind, Passive Perception loses 5.
    const passive = Number(actor.system?.skills?.prc?.passive) - (hardToPerceive(hidden.actor) ? 5 : 0);
    out.push({ token, passive, ...sightingOf(token, hidden) });
  }
  return out;
}

/**
 * The Perception check as core/vision/search.mjs reads it. The d20s are only returned for a check with Disadvantage (two d20s,
 * the lowest kept): it is the only case where the total without Disadvantage is drawn from them. The rerolled d20s (Lucky…)
 * are set aside.
 * @param {D20Roll} roll
 * @returns {{total: number, d20: number[], kept: number|null}}
 */
export function perceptionRollParts(roll) {
  const total = roll?.total;
  if ( !roll?.hasDisadvantage ) return { total, d20: [], kept: null };
  const results = (roll.dice?.[0]?.results ?? []).filter(r => !r.rerolled);
  const d20 = results.map(r => r.result);
  const kept = results.find(r => r.active)?.result ?? null;
  return { total, d20, kept };
}
