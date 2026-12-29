/**
 * Hide (2024 rules, PHB glossary: "The Hide action lets you try to
 * hide") read in Foundry. Conditions: Heavily Obscured, or Three-Quarters Cover / Total Cover, AND out of the line
 * of sight of any enemy. The engine judges the second exactly (simulated vision, adapter/vision/vision.mjs);
 * the first follows from it — if no enemy sees you, it is darkness, a cover or its senses —, except
 * enemies that see nothing anyway (Blinded): up to the GM to decide.
 * Successful, Hide is an effect on the actor, which carries the DC to locate you; the engine makes it invisible to its
 * enemies (§185).
 */

import { MODULE_ID } from "../../constants.mjs";
import { canLocate, isVisionAvailable } from "./vision.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { areEnemies } from "../table/factions.mjs";
import { contentOf } from "../content/content.mjs";
import { coverBodies, rectOf, bodySpaceOf, lineHeights } from "../attack/cover.mjs";
import { screenedByLarger } from "../../core/vision/hide-screen.mjs";

export const OUT_OF_ACTION = ["incapacitated", "unconscious", "paralyzed", "petrified", "stunned", "dead"];

/**
 * The active enemies who see this token, on its scene. null if the simulated vision is out of service
 * (no judgement is made).
 * @returns {TokenDocument[]|null}
 */
export function enemiesSeeing(token) {
  if ( !isVisionAvailable() || !token?.parent ) return null;
  const defeated = CONFIG.specialStatusEffects.DEFEATED;
  const seeing = token.parent.tokens.filter(other => (other !== token) && other.actor && !other.hidden && !isObjectToken(other)
    && areEnemies(token, other)
    && !OUT_OF_ACTION.some(s => other.actor.statuses.has(s)) && !other.actor.statuses.has(defeated)
    && (canLocate(other, token) === true));
  // Naturally Stealthy: an enemy who sees the bearer only through a creature larger than them does not prevent them from
  // hiding.
  if ( !seeing.length || !token.actor?.items?.some(i => contentOf(i).entry?.hidesBehindLarger === true) ) return seeing;
  const hider = { rect: rectOf(token), size: token.actor.system?.traits?.size };
  return seeing.filter(other => !screenedByLarger(rectOf(other), hider, coverBodies(other, token)
    .map(t => { const space = bodySpaceOf(t); return { rect: rectOf(t), size: t.actor.system?.traits?.size, bottom: space.bottom, top: space.top }; }),
    lineHeights(other, token)));
}

/** An actor's Hide effects. */
export function hiddenEffectsOf(actor) {
  return (actor?.effects ?? []).filter(e => e.getFlag?.(MODULE_ID, "hidden"));
}

/** Data of the successful Hide effect: the Invisible condition, and the DC to locate you. */
export function hiddenEffectData(dc, name) {
  return {
    // §185: not the core's Invisible condition (it also hid the token from the group); the engine makes it invisible to its
    // enemies alone.
    name, img: "icons/svg/cowled.svg", transfer: false, disabled: false, statuses: [], changes: [],
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    flags: { [MODULE_ID]: { hidden: { dc } } }
  };
}
