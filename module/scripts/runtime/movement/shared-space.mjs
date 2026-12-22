/**
 * MOV-178 to MOV-181: in a started combat, a creature that ends its turn in another creature's space falls Prone where it stands
 * (core/movement/shared-space.mjs has the rule). Played by the active GM; one line in the chat gives the reason.
 */

import { proneFrom } from "../../core/movement/shared-space.mjs";
import { footprintGap } from "../../core/movement/movement.mjs";
import { overlapsVertically } from "../../core/movement/space.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { grappleEffectsOf, grapplerOf, sizeRankOf } from "../../adapter/attack/grapple.mjs";
import { immuneTo } from "../../adapter/effects/effect-applier.mjs";
import { setStatus } from "../../adapter/effects/conditions.mjs";
import { swallowerOf } from "../../adapter/monsters/swallow.mjs";
import { footprintOf, isDefeated } from "../../adapter/movement/movement.mjs";
import { sharesSpaceWith } from "../../adapter/movement/space-sharing.mjs";
import { mountOf } from "../../adapter/summons/mount.mjs";
import { isIntangible } from "../../adapter/summons/pilot.mjs";
import { positionOf } from "../../adapter/turn/turn.mjs";
import { isHidden } from "../../adapter/vision/stealth.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { locEsc, log, say } from "../shared.mjs";
import { publicName } from "../table/shown-name.mjs";

/**
 * A living creature that takes its space: no object, trap, container, vehicle nor corpse, no swarm
 * (it shares its space), and not one inside its swallower.
 */
const inTheWay = token => (token?.actor?.system?.isCreature === true) && !isIntangible(token)
  && !isDefeated(token) && !token.actor.system.details?.type?.swarm && !swallowerOf(token);

/** Is one of the two carried by the other: rider and mount, grappler and victim? */
function heldTogether(a, b) {
  const holds = (holder, held) => (mountOf(held) === holder)
    || grappleEffectsOf(held.actor).some(effect => { const by = grapplerOf(effect); return !!by && (by.uuid === holder.actor.uuid); });
  return holds(a, b) || holds(b, a);
}

/** The creatures in the space of this one, unseen ones included. A gridless scene has no spaces to compare: none. */
function sharing(token) {
  const scene = token.parent;
  if ( !scene || scene.grid.isGridless ) return [];
  const mine = footprintOf(token);
  const slice = positionOf(token._source);
  return scene.tokens.filter(other => (other !== token) && (other._source.level === token._source.level)
    && (footprintGap(mine, footprintOf(other)) === 0) && overlapsVertically(slice, positionOf(other._source), scene.grid.distance)
    && inTheWay(other) && !sharesSpaceWith(token, other) && !heldTogether(token, other));
}

/** May the table be told that this creature is there? */
const inPlainSight = token => !token.hidden && (token.disposition !== CONST.TOKEN_DISPOSITIONS.SECRET)
  && !token.actor.statuses.has("invisible") && !isHidden(token);

async function fall(token) {
  const actor = token.actor;
  if ( !inTheWay(token) || actor.statuses.has("prone") ) return;
  const from = proneFrom(sizeRankOf(actor), sharing(token).map(other => ({ token: other, size: sizeRankOf(other.actor) })));
  if ( !from.length ) return;
  if ( immuneTo(actor, ["prone"]).length ) return void log(`${token.name}: ends its turn in another creature's space, immune to Prone`);
  await setStatus(actor, "prone", true);
  if ( !actor.statuses.has("prone") ) return;
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  const seen = from.some(f => inPlainSight(f.token));
  const name = publicName(token);
  // A creature hidden from the table is not told of: the line then gives no reason, and the GMs get theirs apart.
  await say({ alias: name }, locEsc(seen ? "EspacePartage.ATerre" : "EspacePartage.ATerreSansRaison", { name }), null,
    inPlainSight(token) ? {} : { whisper: gms });
  if ( !seen ) await say({ alias: token.name }, locEsc("EspacePartage.PourLeMJ", { name: token.name, other: from[0].token.name }), null, { whisper: gms });
  log(`${token.name}: ends its turn in the space of ${from.map(f => f.token.name).join(", ")}, Prone`);
}

function onTurnChange(combat, prior, current) {
  if ( !combat.started || turnWentBack(prior, current) ) return;
  const token = combat.combatants.get(prior?.combatantId)?.token;
  if ( !token?.actor ) return;
  return enqueue(`sharedSpace:${token.uuid}`, () => fall(token));
}

export function registerSharedSpace() {
  route("combatTurnChange", onTurnChange, { executor: true, label: "turn ended in another creature's space: Prone not judged" });
}
