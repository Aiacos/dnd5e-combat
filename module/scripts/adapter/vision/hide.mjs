/**
 * Furtivité (Hide, règles 2024, glossaire du PHB : « L'action Furtivité vous permet d'essayer de vous
 * cacher ») lue dans Foundry. Conditions : Visibilité nulle, ou abri supérieur / total, ET hors du champ
 * de vision de tout ennemi. Le moteur juge la seconde exactement (vision simulée, adapter/vision/vision.mjs) ;
 * la première en découle — si aucun ennemi ne vous voit, c'est l'obscurité, un abri ou ses sens —, sauf
 * des ennemis qui ne voient de toute façon rien (Aveuglés) : au MJ de trancher.
 * Réussie, la Furtivité est un effet sur l'acteur, qui porte le DD pour vous localiser ; le moteur le rend invisible à ses ennemis (§185).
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
 * Les ennemis actifs qui voient ce token, sur sa scène. null si la vision simulée est hors service
 * (on ne juge pas).
 * @returns {TokenDocument[]|null}
 */
export function enemiesSeeing(token) {
  if ( !isVisionAvailable() || !token?.parent ) return null;
  const defeated = CONFIG.specialStatusEffects.DEFEATED;
  const seeing = token.parent.tokens.filter(other => (other !== token) && other.actor && !other.hidden && !isObjectToken(other)
    && areEnemies(token, other)
    && !OUT_OF_ACTION.some(s => other.actor.statuses.has(s)) && !other.actor.statuses.has(defeated)
    && (canLocate(other, token) === true));
  // Discrétion naturelle : un ennemi qui ne voit le porteur qu'à travers une créature plus grande que lui ne l'empêche pas de se
  // cacher.
  if ( !seeing.length || !token.actor?.items?.some(i => contentOf(i).entry?.hidesBehindLarger === true) ) return seeing;
  const hider = { rect: rectOf(token), size: token.actor.system?.traits?.size };
  return seeing.filter(other => !screenedByLarger(rectOf(other), hider, coverBodies(other, token)
    .map(t => { const space = bodySpaceOf(t); return { rect: rectOf(t), size: t.actor.system?.traits?.size, bottom: space.bottom, top: space.top }; }),
    lineHeights(other, token)));
}

/** Les effets de Furtivité d'un acteur. */
export function hiddenEffectsOf(actor) {
  return (actor?.effects ?? []).filter(e => e.getFlag?.(MODULE_ID, "hidden"));
}

/** Données de l'effet de Furtivité réussie : l'état Invisible, et le DD pour vous localiser. */
export function hiddenEffectData(dc, name) {
  return {
    // §185 : pas l'état Invisible du cœur (il cachait aussi le token au groupe) ; le moteur le rend invisible à ses ennemis seuls.
    name, img: "icons/svg/cowled.svg", transfer: false, disabled: false, statuses: [], changes: [],
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    flags: { [MODULE_ID]: { hidden: { dc } } }
  };
}
