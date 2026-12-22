/**
 * Summoned objects tied to their spell's range (`summon.pilot.leash`: Mage Hand, Dancing Lights) and hovering summons (`summon.flies`).
 *
 *  - range: the object vanishes as soon as it is farther from its caster than the spell's range, whatever moved either of them (a
 *    command, a push, a teleport, a fall) and whatever the turn; also when it is placed too far (dnd5e's own placement has no range
 *    limit, dnd5e 6.1.2 `TokenPlacement`), and when its caster leaves the scene;
 *  - flight: dnd5e gives the Falling condition to a token above the ground with neither a Fly Speed nor hover
 *    (documents/token.mjs `_isFalling`), and Mage Hand's actor has no speed at all: speed, hover, mode and height go in before the
 *    token is created (`dnd5e.preSummonToken`, documents/activity/summon.mjs), on the summoning client.
 */

import { pilotOf, beyondSpellRange, leashedObjectsOf } from "../../adapter/summons/pilot.mjs";
import { summonRuleOf } from "../../adapter/content/content.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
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

/** A token moved: an object checks its own distance; a caster, those of its objects (one left on another scene is out of range). */
async function onMoveToken(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( pilot ) return checkObject(pilot);
  for ( const { token, item } of leashedObjectsOf(tokenDoc.actor) ) {
    const own = (token.parent === tokenDoc.parent) ? pilotOf(token) : null;
    if ( own ) await checkObject(own);
    else if ( token.parent !== tokenDoc.parent ) await leaveRange(token, item, "left on another scene by its caster");
  }
}

async function onCreateToken(tokenDoc) {
  const pilot = pilotOf(tokenDoc);
  if ( pilot ) await checkObject(pilot);
}

/** A caster's token leaves its scene (region teleport, removal): its objects there go, unless another of its tokens remains. */
async function onDeleteToken(tokenDoc) {
  const { actor, parent: scene } = tokenDoc;
  if ( !actor ) return;
  for ( const { token, item } of leashedObjectsOf(actor) ) {
    if ( (token.parent !== scene) || (token.id === tokenDoc.id) ) continue;
    if ( tokenDoc.actorLink && scene.tokens.some(t => (t.id !== tokenDoc.id) && t.actorLink && (t.actorId === tokenDoc.actorId)) ) continue;
    await leaveRange(token, item, "its caster left the scene");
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
  route("deleteToken", onDeleteToken, { executor: true, label: "summoned object: caster gone, not removed" });
}
