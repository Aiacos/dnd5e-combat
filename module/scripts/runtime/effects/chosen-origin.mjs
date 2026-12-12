/**
 * `chosenOrigin` (Arcana Unleashed, Beguiling Shot: "charmed by you or by an ally of your choice within 30 feet of the target"): when an
 * effect of such an item is placed on another creature, the item's owner chooses the creature it comes from — itself, or an ally within
 * the rule's distance of the bearer. The choice is written on the effect (flag `originActor`, adapter/engine/facts.mjs `originActorOf`), which
 * the Core then reads as the charmer of a Charmed effect (adapter/effects/conditions.mjs `charmersOf`) and as the origin whose gestures end it
 * (`breaksOnOrigin`, runtime/effects/breaks.mjs). No ally in reach: nothing is asked, the owner stays the origin.
 *
 * On the active GM (`createActiveEffect`), as the other endings; the question goes to the owner's player (adapter/engine/choices.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { ORIGIN_ACTOR_FLAG, originItemOf } from "../../adapter/engine/facts.mjs";
import { areAllies } from "../../adapter/table/factions.mjs";
import { distanceBetween } from "../../adapter/turn/turn.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { locEsc, log, notice, say } from "../shared.mjs";

/** The token of an actor on this scene, or null. */
function tokenIn(actor, scene) {
  if ( !actor || !scene ) return null;
  if ( actor.isToken ) return (actor.token?.parent === scene) ? actor.token : null;
  return scene.tokens.find(t => t.actorLink && (t.actorId === actor.id)) ?? null;
}

/** The owner's allies within reach of the bearer, alive and visible on the scene (the owner and the bearer excluded). */
function alliesInReach(owner, bearer, rule) {
  const reach = lengthIn(rule.distance, rule.units, bearer.parent.grid.units);
  return bearer.parent.tokens.filter(t => t.actor && (t !== owner) && (t !== bearer) && !t.hidden && t.object
    && ((t.actor.system.attributes?.hp?.value ?? 0) > 0) && areAllies(owner, t)
    && (distanceBetween(bearer, t).value <= reach + 1e-6));
}

async function onCreateEffect(effect) {
  const actor = effect.parent;
  if ( (actor?.documentName !== "Actor") || effect.getFlag(MODULE_ID, ORIGIN_ACTOR_FLAG) ) return;
  const item = originItemOf(effect);
  const rule = item ? contentOf(item).entry?.chosenOrigin : null;
  const caster = item?.actor;
  if ( !rule || !caster || (caster === actor) ) return;
  const scene = actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene);
  const bearer = tokenIn(actor, scene);
  const owner = tokenIn(caster, scene);
  if ( !bearer || !owner ) return;
  const allies = alliesInReach(owner, bearer, rule);
  if ( !allies.length ) return;
  return enqueue(`chosenOrigin:${caster.uuid}`, async () => {
    const options = [owner, ...allies].map(t => ({ id: t.actor.uuid, label: t.name, icon: "fa-solid fa-heart" }));
    const answer = await askChoice(caster, { actor: caster.uuid, item: item.name, options,
      prompt: locEsc("OrigineChoisie.Question", { effect: effect.name, name: bearer.name }) });
    const chosen = allies.find(t => t.actor.uuid === answer?.id);
    if ( !chosen || !actor.effects.has(effect.id) ) return;
    await effect.setFlag(MODULE_ID, ORIGIN_ACTOR_FLAG, chosen.actor.uuid);
    log(`${item.name}: "${effect.name}" on ${bearer.name} comes from ${chosen.name}`);
    notice(bearer, effect.name, "effectOn", { all: true, action: "control", outcome: "success" });
    await say({ actor: caster }, locEsc("OrigineChoisie.Carte", { effect: effect.name, name: bearer.name, origin: chosen.name }));
  });
}

export function registerChosenOrigin() {
  route("createActiveEffect", onCreateEffect, { executor: true, label: "chosen origin of an effect: not asked" });
}
