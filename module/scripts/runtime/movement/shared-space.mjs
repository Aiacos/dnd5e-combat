/**
 * MOV-178 to MOV-181: in a started combat, a creature that ends its turn in another creature's space falls Prone where it stands
 * (core/movement/shared-space.mjs has the rule). Played by the active GM; one line in the chat gives the reason.
 */

import { MODULE_ID } from "../../constants.mjs";
import { heightsCross, proneFrom, summonHasBody } from "../../core/movement/shared-space.mjs";
import { footprintGap } from "../../core/movement/movement.mjs";
import { verticalExtent } from "../../core/movement/space.mjs";
import { turnWentBack } from "../../core/turn/turn.mjs";
import { grappleEffectsOf, grapplerOf, sizeRankOf } from "../../adapter/attack/grapple.mjs";
import { summonRuleOf } from "../../adapter/content/content.mjs";
import { immuneTo } from "../../adapter/effects/effect-applier.mjs";
import { setStatus } from "../../adapter/effects/conditions.mjs";
import { swallowerOf } from "../../adapter/monsters/swallow.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { cellKey, footprintOf, isDefeated } from "../../adapter/movement/movement.mjs";
import { sharesSpaceWith } from "../../adapter/movement/space-sharing.mjs";
import { mountOf } from "../../adapter/summons/mount.mjs";
import { placingItemOf } from "../../adapter/summons/summon-item.mjs";
import { positionOf } from "../../adapter/turn/turn.mjs";
import { isHidden } from "../../adapter/vision/stealth.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { locEsc, log, say } from "../shared.mjs";
import { publicName } from "../table/shown-name.mjs";

export const SHARED_SPACE_SETTING = "sharedSpaceProne";

/**
 * `flags.dnd5e-combat.noBody` on a token: a spell placed it and it has no body. Noted as it is summoned, because the summoning item may
 * be gone right after: dnd5e deletes a scroll read to the last one, and the token's origin then leads nowhere.
 */
const NO_BODY = "noBody";

function onPreSummonToken(activity, _profile, config) {
  if ( !summonHasBody(summonRuleOf(activity?.item)) ) config.tokenUpdates[`flags.${MODULE_ID}.${NO_BODY}`] = true;
}

/**
 * A living creature that takes its space: no object, trap, container, vehicle nor corpse, no swarm (it shares its space), nothing a spell
 * placed that has no body, and not one inside its swallower.
 */
const inTheWay = token => (token?.actor?.system?.isCreature === true) && !isObjectToken(token)
  && !token.flags?.[MODULE_ID]?.[NO_BODY] && !isDefeated(token) && summonHasBody(summonRuleOf(placingItemOf(token)))
  && !token.actor.system.details?.type?.swarm && !swallowerOf(token);

/** Is one of the two carried by the other: rider and mount, grappler and victim? */
function heldTogether(a, b) {
  const holds = (holder, held) => (mountOf(held) === holder)
    || grappleEffectsOf(held.actor).some(effect => { const by = grapplerOf(effect); return !!by && (by.uuid === holder.actor.uuid); });
  return holds(a, b) || holds(b, a);
}

/** Are two hexagon tokens close enough to have a space in common? Their boxes, one space wider: a token off its hexagon is snapped to one. */
function boxesMeet(a, b) {
  const { sizeX, sizeY } = a.parent.grid;
  const [p, q] = [a, b].map(t => ({ x: t._source.x, y: t._source.y, ...t.getSize(t._source) }));
  return (p.x < q.x + q.width + sizeX) && (q.x < p.x + p.width + sizeX) && (p.y < q.y + q.height + sizeY) && (q.y < p.y + p.height + sizeY);
}

/**
 * Does another token have a space of the grid in common with this one? On hexagons, the spaces the core gives them: a rectangle of them is
 * wrong. The core sweeps the walls for each token it is asked about: this one's spaces are asked for once, and only when another is near.
 */
function spaceSharer(token) {
  if ( !token.parent.grid.isHexagonal ) return other => footprintGap(footprintOf(token), footprintOf(other)) === 0;
  const cells = t => t.getOccupiedGridSpaceOffsets(t._source).map(cellKey);
  let mine = null;
  return other => boxesMeet(token, other) && cells(other).some(key => (mine ??= new Set(cells(token))).has(key));
}

/**
 * The creatures in the space of this one, invisible and hiding ones included; what the GM hid is out of play. A gridless scene has no
 * spaces to compare: none.
 */
function sharing(token) {
  const scene = token.parent;
  if ( !scene || scene.grid.isGridless ) return [];
  const inCommon = spaceSharer(token);
  const extent = t => verticalExtent(positionOf(t._source), scene.grid.distance);
  return scene.tokens.filter(other => (other !== token) && !other.hidden && (other._source.level === token._source.level)
    && heightsCross(extent(token), extent(other)) && inTheWay(other) && inCommon(other)
    && !sharesSpaceWith(token, other) && !heldTogether(token, other));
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
  const shown = inPlainSight(token);
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  const seen = from.some(f => inPlainSight(f.token));
  const name = shown ? publicName(token) : token.name;   // the line of an unseen creature goes to the GMs, who read its name
  // A creature hidden from the table is not told of: the line then gives no reason, and the GMs get theirs apart.
  await say({ alias: name }, locEsc(seen ? "EspacePartage.ATerre" : "EspacePartage.ATerreSansRaison", { name }), null,
    shown ? {} : { whisper: gms });
  if ( !seen ) await say({ alias: token.name }, locEsc("EspacePartage.PourLeMJ", { name: token.name, other: from[0].token.name }), null, { whisper: gms });
  log(`${token.name}: ends its turn in the space of ${from.map(f => f.token.name).join(", ")}, Prone`);
}

function onTurnChange(combat, prior, current) {
  if ( !combat.started || !game.settings.get(MODULE_ID, SHARED_SPACE_SETTING) || turnWentBack(prior, current) ) return;
  const token = combat.combatants.get(prior?.combatantId)?.token;
  if ( !token?.actor ) return;
  return enqueue(`sharedSpace:${token.uuid}`, () => fall(token));
}

export function registerSharedSpace() {
  game.settings.register(MODULE_ID, SHARED_SPACE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SHARED_SPACE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SHARED_SPACE_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  route("dnd5e.preSummonToken", onPreSummonToken, { always: true, label: "summon: not marked as having no body" });
  route("combatTurnChange", onTurnChange, { executor: true, label: "turn ended in another creature's space: Prone not judged" });
}
