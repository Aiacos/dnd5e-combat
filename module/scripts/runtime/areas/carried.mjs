/**
 * F2: effects an area carries (item key `zoneCarries`: Dirge's ban on healing, Spellfire Storm's lost spells). A creature the area
 * affects (the area's own rule: not the creatures the caster spared, not the caster of a personal-range area, not a defeated one) holds a
 * copy of each listed effect of the item while it stands in the area; the copy goes when it leaves, when the area ends or when the
 * creature is no longer affected. Unlike `zoneEffects` (the core's region behavior, which gives the effect to any token that enters), the
 * spared creatures are left alone. Kept in step on every change of the area (it appears, it moves) and of a token (it moves). GM only.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { readAreaState, lastingRegions } from "../../adapter/areas/areas.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { isAffectable, inArea } from "./areas.mjs";

const FLAG = "zoneCarried";

/** The zones of the scene whose item carries effects: region, state, item, effect ids. */
function carrierZones(scene) {
  const zones = [];
  for ( const region of lastingRegions(scene) ) {
    const state = readAreaState(region);
    const message = game.messages.get(state.usage);
    const item = message?.getAssociatedActivity?.()?.item ?? null;
    const ids = item ? contentOf(item).entry?.zoneCarries : null;
    if ( ids?.length ) zones.push({ region, state, item, ids, scaling: Number(message.system?.scaling) || 0 });
  }
  return zones;
}

/** Brings the copies on one token in step with the zones: placed where it is affected and inside, removed elsewhere. */
async function syncToken(token, zones) {
  const actor = token.actor;
  if ( !actor || isObjectToken(token) ) return 0;   // AOE-222: an object can be hurt by the area, it does not carry its effect
  let changed = 0;
  const wanted = new Set();
  for ( const zone of zones ) {
    if ( !isAffectable(token, zone.state) || !inArea(token, zone.region) ) continue;
    for ( const id of zone.ids ) {
      wanted.add(`${zone.region.id}:${id}`);
      const held = actor.effects.some(e => { const f = e.getFlag(MODULE_ID, FLAG); return f && (f.region === zone.region.id) && (f.effect === id); });
      if ( held ) continue;
      const placed = await placeItemEffect(zone.item, id, actor, { scaling: zone.scaling, flags: { [MODULE_ID]: { [FLAG]: { region: zone.region.id, effect: id } } } });
      if ( placed ) { changed++; log(`${token.name}: carries "${placed.name}" while in "${zone.region.name}"`); }
    }
  }
  const gone = actor.effects.filter(e => { const f = e.getFlag(MODULE_ID, FLAG); return f && !wanted.has(`${f.region}:${f.effect}`); }).map(e => e.id);
  const left = gone.filter(id => actor.effects.has(id));
  // One by one: an effect removed in the meantime (dnd5e, another client) must not fail the others.
  for ( const id of left ) if ( actor.effects.has(id) ) await actor.deleteEmbeddedDocuments("ActiveEffect", [id]).catch(() => null);   // silent: may already be deleted
  if ( left.length ) { changed += left.length; log(`${token.name}: ${left.length} carried effect(s) removed`); }
  return changed;
}

/** Every token of the scene (or the given ones), in step. Serialized per scene. */
function syncScene(scene, tokens=null) {
  if ( !scene ) return null;
  return enqueue(`zone-carried:${scene.id}`, async () => {
    const zones = carrierZones(scene);
    for ( const token of tokens ?? scene.tokens ) {
      if ( !zones.length && !token.actor?.effects.some(e => e.getFlag(MODULE_ID, FLAG)) ) continue;
      await syncToken(token, zones);
    }
  });
}

/** What decides who is inside an area: its shapes, its elevation and its levels (a Set of ids, listed in a stable order). The area's own state flag changes without moving it (hit marks). */
const shapeKey = region => JSON.stringify([region.shapes?.map(shape => (shape.toObject ? shape.toObject() : shape)) ?? [], region.elevation ?? null, [...(region.levels ?? [])].sort()]);
const seenShapes = new Map();

/** A defeated creature is no longer affected by the area (and is again once raised): its carried copies follow. */
function onStatusChange(effect) {
  if ( !effect.statuses?.has?.(CONFIG.specialStatusEffects.DEFEATED) ) return null;
  const actor = effect.parent;
  const tokens = actor?.getActiveTokens?.(false, true) ?? [];
  const scene = tokens[0]?.parent;
  return scene ? syncScene(scene, tokens) : null;
}

/** A deleted token no longer stands anywhere: a linked actor would keep the copies the token earned (other tokens of it stay in step). */
async function onDeleteToken(token) {
  const actor = token.actor;
  if ( actor && token.actorLink ) {
    const others = actor.getActiveTokens?.(false, true)?.filter(t => t.id !== token.id) ?? [];
    if ( !others.length ) {
      const ids = actor.effects.filter(e => e.getFlag(MODULE_ID, FLAG)).map(e => e.id);
      for ( const id of ids ) if ( actor.effects.has(id) ) await actor.deleteEmbeddedDocuments("ActiveEffect", [id]).catch(() => null);   // silent: may already be deleted
      if ( ids.length ) log(`${token.name}: ${ids.length} carried effect(s) removed with the token`);
    }
  }
}

export function registerCarried() {
  const label = "area: carried effects not kept in step";
  // The area appears (its state is written on it), moves or changes shape: everyone is looked at again. A write that moves nothing is skipped.
  route("updateRegion", region => {
    if ( !readAreaState(region)?.usage ) return null;
    const key = shapeKey(region);
    if ( seenShapes.get(region.id) === key ) return null;
    seenShapes.set(region.id, key);
    return syncScene(region.parent);
  }, { executor: true, label });
  route("deleteRegion", region => { seenShapes.delete(region.id); return syncScene(region.parent); }, { executor: true, label });
  // A token moves (a second later the move is settled, as for the other area rules), appears, falls, is removed.
  route("moveToken", token => {
    if ( token.movement?.state === "pending" ) return;
    setTimeout(() => syncScene(token.parent, [token])?.catch(err => console.error(`${MODULE_ID} | carried effects`, err)), 1000);
  }, { executor: true, label });
  route("createToken", token => syncScene(token.parent, [token]), { executor: true, label });
  route("deleteToken", onDeleteToken, { executor: true, label });
  route("createActiveEffect", onStatusChange, { executor: true, label });
  route("deleteActiveEffect", onStatusChange, { executor: true, label });
}
