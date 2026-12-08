/**
 * Areas held by a caster mark (Core#tiny-hut, Discord 2026-12-06): a spell without concentration, cast on oneself, that leaves an area
 * on the scene and a mark on its caster (Tiny Hut: the mark holds the globe). Concentration ties its areas to the concentration effect
 * (adapter/spells/concentration.mjs); nothing tied these, so removing the mark left the area on the scene. The mark now holds its areas: the
 * region carries `flags.dnd5e-combat.heldBy` = the mark's uuid, set when the mark appears; the mark going takes its areas, and the last
 * of its areas going takes the mark.
 */

import { MODULE_ID } from "../../constants.mjs";
import { originItemOf } from "../engine/facts.mjs";

export const HELD_BY_FLAG = "heldBy";

/** Does the item need concentration? */
const concentrates = item => !!(item?.requiresConcentration || item?.system?.properties?.has?.("concentration"));

/**
 * The item a caster mark comes from, or null: an effect on the actor that owns its origin item (the caster), not a concentration, the
 * item without concentration and cast on oneself (range "self").
 * @param {ActiveEffect} effect
 * @returns {Item|null}
 */
export function heldMarkItem(effect) {
  const actor = effect?.parent;
  if ( (actor?.documentName !== "Actor") || effect.statuses?.has?.(CONFIG.specialStatusEffects.CONCENTRATING) ) return null;
  const item = originItemOf(effect);
  if ( !item || (item.actor !== actor) || concentrates(item) ) return null;
  return (item.system?.range?.units === "self") ? item : null;
}

/** The lasting regions this item placed, on every scene (not those a concentration holds, not the passing ones of an instant). */
function regionsOfItem(item) {
  const out = [];
  for ( const scene of game.scenes ?? [] ) {
    for ( const region of scene.regions ) {
      if ( region.getFlag("dnd5e", "item") !== item.uuid ) continue;
      if ( region.getFlag(MODULE_ID, "concentration") || region.getFlag(MODULE_ID, "transient") ) continue;
      out.push(region);
    }
  }
  return out;
}

/** Has the effect's time-based duration run out (start + seconds reached by the world time)? */
export function timeRanOut(effect, now=game.time?.worldTime) {
  if ( effect?.duration?.expired === true ) return true;
  const end = Number(effect?.start?.time) + Number(effect?.duration?.seconds);
  return Number.isFinite(end) && Number.isFinite(now) && (end <= now);
}

/** The regions a mark holds, on every scene. */
export function regionsHeldBy(effect) {
  const out = [];
  for ( const scene of game.scenes ?? [] ) {
    for ( const region of scene.regions ) if ( region.getFlag(MODULE_ID, HELD_BY_FLAG) === effect.uuid ) out.push(region);
  }
  return out;
}

/**
 * A caster mark has just appeared: the areas of its item that nothing holds yet are now held by it. Returns the regions tied.
 * @param {ActiveEffect} effect
 * @returns {Promise<RegionDocument[]>}
 */
export async function tieHeldRegions(effect) {
  const item = heldMarkItem(effect);
  if ( !item ) return [];
  const untied = regionsOfItem(item).filter(r => !r.getFlag(MODULE_ID, HELD_BY_FLAG));
  for ( const region of untied ) await region.setFlag(MODULE_ID, HELD_BY_FLAG, effect.uuid);
  return untied;
}

/**
 * A caster mark is gone: the areas it held go with it. An area placed before this behaviour existed holds no flag: when the mark held
 * nothing, the untied areas of its item go (only when no other mark of the item stays on the caster).
 * @param {ActiveEffect} effect  The deleted effect.
 * @returns {Promise<number>}  The number of regions removed.
 */
export async function removeHeldRegions(effect) {
  let regions = regionsHeldBy(effect);
  if ( !regions.length ) {
    const item = heldMarkItem(effect);
    const stays = item && (effect.parent?.effects ?? []).some(e => (e.id !== effect.id) && (heldMarkItem(e) === item));
    regions = (item && !stays) ? regionsOfItem(item).filter(r => !r.getFlag(MODULE_ID, HELD_BY_FLAG)) : [];
  }
  let removed = 0;
  for ( const region of regions ) {
    if ( !region.parent?.regions.has(region.id) ) continue;
    await region.delete().catch(() => null);   // silent: may already be deleted (another client, a cascade)
    removed++;
  }
  return removed;
}

/**
 * An area is gone: the mark that held it ends when it held nothing else (the hut gone, its globe no longer protects). Returns the mark
 * removed, or null.
 * @param {RegionDocument} region  The deleted region.
 * @returns {Promise<ActiveEffect|null>}
 */
export async function releaseHeldMark(region) {
  const uuid = region.getFlag(MODULE_ID, HELD_BY_FLAG);
  const effect = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  if ( !effect?.parent?.effects?.has?.(effect.id) ) return null;
  if ( regionsHeldBy(effect).some(r => r.id !== region.id) ) return null;
  // Both ran out together (8 hours): the mark's own expiry removes it at the same moment — a second delete would fail on the server.
  if ( timeRanOut(effect) ) return null;
  await effect.delete().catch(() => null);   // silent: may already be deleted (another client, a cascade)
  return effect;
}

/**
 * `endsWhen.leavesArea`: the bearer of the mark stands outside every area the mark holds (Tiny Hut: "the spell ends if you leave
 * the Emanation"). False when the mark holds no area on the token's scene (nothing to leave).
 * @param {ActiveEffect} effect
 * @param {TokenDocument} token  The bearer's token.
 * @param {(token: TokenDocument, region: RegionDocument) => boolean} inside
 */
export function leftHeldAreas(effect, token, inside) {
  const regions = regionsHeldBy(effect).filter(r => r.parent === token?.parent);
  return regions.length > 0 && !regions.some(r => inside(token, r));
}
