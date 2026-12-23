/**
 * Summoned objects tied to their spell's range (`summon.pilot.leash`: Mage Hand, Dancing Lights) and hovering summons (`summon.flies`).
 *
 *  - range: the object vanishes as soon as it is farther from its caster than the spell's range, whatever moved either of them (a
 *    command, a push, a teleport, a fall) and whatever the turn; also when it is placed too far (dnd5e's own placement has no range
 *    limit, dnd5e 6.1.2 `TokenPlacement`), and when its caster leaves the scene;
 *  - another scene: an unlinked caster becomes another token there; whatever it summoned is told, and its areas (adapter/summons/caster-moved.mjs);
 *  - flight: dnd5e gives the Falling condition to a token above the ground with neither a Fly Speed nor hover
 *    (documents/token.mjs `_isFalling`), and Mage Hand's actor has no speed at all: speed, hover, mode and height go in before the
 *    token is created (`dnd5e.preSummonToken`, documents/activity/summon.mjs), on the summoning client.
 */

import { pilotOf, beyondSpellRange, leashedObjectsOf, tokensOfActorOn } from "../../adapter/summons/pilot.mjs";
import { areasNaming, readdress, readdressArea, readdressDependents, readdressEffects, summonsNaming } from "../../adapter/summons/caster-moved.mjs";
import { summonRuleOf } from "../../adapter/content/content.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { arrived, moveWritten } from "./arrival.mjs";
import { vanish } from "./pilot.mjs";

/** One removal at a time per object: a caster's walk in several segments asks for it several times. */
function leaveRange(token, item, reason) {
  return enqueue(`leash:${token.uuid}`, async () => {
    if ( !token.parent?.tokens.has(token.id) ) return;
    await vanish(token, { reason, text: { key: "Pilote.HorsPortee", data: { name: token.name, item: item.name } } });
  });
}

/** The object itself, just placed or moved. */
async function checkObject(pilot) {
  if ( pilot.rule.leash && beyondSpellRange(pilot) ) await leaveRange(pilot.token, pilot.item, `out of range of ${pilot.item.name}`);
}

/**
 * A token moved: an object checks its own distance, then again once dnd5e has written its move on it, before it leaves (it may be back in
 * range by then); a caster, those of its objects. An object on another scene is left behind when its caster has no token there any more, or
 * plays on the active scene while the object's is no longer it — a token the GM only moves on a scene being prepared leaves it alone.
 */
async function onMoveToken(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( pilot ) {
    if ( !pilot.rule.leash || !beyondSpellRange(pilot) ) return;
    await moveWritten(tokenDoc);
    return checkObject(pilot);
  }
  const scene = tokenDoc.parent;
  for ( const { token, item } of leashedObjectsOf(tokenDoc) ) {
    if ( token.parent === scene ) {
      const own = pilotOf(token);
      if ( own ) await checkObject(own);
    }
    else if ( scene.active || !tokensOfActorOn(item.actor, token.parent).length ) await leaveRange(token, item, "left on another scene by its caster");
  }
}

/** Placed out of range, the object leaves once the engine has written on it all that its creation asks for. */
async function onCreateToken(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( !pilot?.rule.leash || !beyondSpellRange(pilot) ) return;
  await arrived(tokenDoc);
  await checkObject(pilot);
}

/** The caster's token is now another one, on another scene. In the queue of the removals: a write never reaches a token already gone. */
async function onCasterMoved(tokenDoc, { replacements }={}) {
  const to = replacements?.[tokenDoc.id];
  if ( !to ) return;
  const from = tokenDoc.uuid;
  // Read before any wait: a linked caster keeps its actor, an unlinked one loses this one with its token.
  const held = Array.from(tokenDoc.actor?.effects ?? []).filter(e => e.uuid?.startsWith(`${from}.`));
  await Promise.all([readdressEffects(from, to), readdressDependents(held, from, to), ...areasNaming(from, to).map(area => readdressArea(area, from, to)),
    ...summonsNaming(from, to).map(summon => enqueue(`leash:${summon.token.uuid}`, () => readdress(summon)))]);
}

/** A caster's token leaves its scene (region teleport, removal): its objects there go, unless another of its tokens remains in range. */
async function onDeleteToken(tokenDoc) {
  const { parent: scene } = tokenDoc;
  for ( const { token, item } of leashedObjectsOf(tokenDoc) ) {
    if ( (token.parent !== scene) || (token.id === tokenDoc.id) ) continue;
    if ( !tokensOfActorOn(item.actor, scene).length ) await leaveRange(token, item, "its caster left the scene");
    else {
      const own = pilotOf(token);
      if ( own ) await checkObject(own);
    }
  }
}

/** A hovering summon: speed, hover, flying mode and height, in the data dnd5e is about to create. */
function onPreSummonToken(activity, _profile, config) {
  const flies = summonRuleOf(activity?.item)?.flies;
  if ( !flies ) return;
  const height = lengthIn(flies.altitude, flies.units, canvas.scene.grid.units);
  config.placement.elevation = (config.placement.elevation ?? 0) + height;
  config.tokenUpdates.movementAction = "fly";
  Object.assign(config.actorUpdates, {
    "system.attributes.movement.speeds.fly": String(flies.speed),
    "system.attributes.movement.units": flies.units,
    "system.attributes.movement.hover": true
  });
}

export function registerLeash() {
  route("dnd5e.preSummonToken", onPreSummonToken, { label: "summon: not placed in flight" });
  route("createToken", onCreateToken, { executor: true, label: "summoned object: placed out of range" });
  route("moveToken", onMoveToken, { executor: true, label: "summoned object: range not checked" });
  route("deleteToken", onCasterMoved, { executor: true, label: "summoned object: caster on another scene, not told" });
  route("deleteToken", onDeleteToken, { executor: true, label: "summoned object: caster gone, not removed" });
}
