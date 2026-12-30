/**
 * Lot F8-A: three more ends of an effect (`endsWhen`, core/content/faerun-f8-a.mjs), played with the other generic ends
 * (runtime/effects/endings.mjs `endEntry`; the end card says why, `FinGenerique.<reason>`). The effect-end and Shield ends run on the active GM;
 * the two-handed end runs on the client of the attacker, on the grip actually rolled (after dnd5e's attack window, `onAttackConfigured`),
 * and a failure there is reported by the router (notice).
 *  - `with`: an effect of the item of that identifier, on the SAME creature, ends (Frozen Haunt with its Hunter's Mark, Crown of Spellfire with
 *    Innate Sorcery);
 *  - `shield`: the bearer dons a Shield (Bladesong);
 *  - `twoHanded`: the bearer makes an attack with a weapon in two hands (Bladesong).
 */

import { identifierOf } from "../../adapter/content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { swungWithTwoHands } from "../../core/attack/attack.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log } from "../shared.mjs";
import { endingEffects, endEntry } from "./endings.mjs";

const sceneOf = actor => (actor.isToken ? actor.token?.parent : (actor.getActiveTokens?.(false, true)?.[0]?.parent ?? canvas?.scene));

/** Ends the entries of an actor that a rule key names, together, under the actor's own queue. */
function endAll(actor, entries, reason) {
  if ( !entries.length ) return;
  const scene = sceneOf(actor);
  return enqueue(`endsWhen:${actor.uuid}`, async () => {
    const done = new Set();
    for ( const e of entries ) await endEntry(e, reason, scene, done);
  });
}

/** An effect is gone: what ended with it (`with`) ends on the creature that bore it. */
async function onDeleteEffect(effect) {
  const actor = (effect.parent?.documentName === "Item") ? effect.parent.parent : effect.parent;
  if ( actor?.documentName !== "Actor" ) return;
  const item = originItemOf(effect);
  const id = item ? identifierOf(item).id : null;
  if ( !id ) return;
  const entries = endingEffects([actor]).filter(e => (e.rule.with === id) && (e.effect !== effect) && (e.effect.parent?.effects?.has(e.effect.id)));
  if ( entries.length ) log(`${actor.name}: "${effect.name}" ended, so do ${entries.map(e => e.effect.name).join(", ")}`);
  return endAll(actor, entries, "with");
}

/** A Shield donned. */
async function onUpdateItem(item, changes) {
  if ( (item.type !== "equipment") || (item.system?.type?.value !== "shield") || (foundry.utils.getProperty(changes, "system.equipped") !== true) ) return;
  const actor = item.parent;
  if ( actor?.documentName !== "Actor" ) return;
  return endAll(actor, endingEffects([actor]).filter(e => e.rule.shield), "shield");
}

/**
 * #519: the creature bears a running effect whose `endsWhen.twoHanded` a two-handed attack would end (Bladesong) — the engine does not
 * pick that grip by itself (runtime/turn/turn.mjs, `gripFacts`).
 */
export function endsOnTwoHands(actor) {
  return !!actor && endingEffects([actor]).some(e => (e.rule.twoHanded === true) && !e.effect.disabled && !e.effect.isSuppressed);
}

/**
 * An attack with a weapon held in two hands (a Two-Handed weapon, or a Versatile one used with two hands) ends what `twoHanded` names.
 * Read once dnd5e's attack window is closed (dice/basic-roll.mjs:137-139): the grip is the one picked there, not the one it opened on,
 * and there is no roll when the window was closed without attacking.
 */
function onAttackConfigured(rolls, config) {
  const activity = config?.subject;
  const actor = activity?.actor;
  const weapon = activity?.item;
  if ( !rolls?.length || !actor || (activity.type !== "attack") || (weapon?.type !== "weapon") ) return true;
  const mode = rolls[0].options?.attackMode ?? config.attackMode;
  if ( !swungWithTwoHands({ mode, properties: weapon.system.properties }) ) return true;
  const entries = endingEffects([actor]).filter(e => e.rule.twoHanded);
  // The promise goes back to the router, which reports a rejection (and shows the notice); the roll itself is not held up.
  return entries.length ? endAll(actor, entries, "twoHanded") : true;
}

export function registerFaerunF8AEndings() {
  route("deleteActiveEffect", onDeleteEffect, { executor: true, label: "effect end with another effect: not played" });
  route("updateItem", onUpdateItem, { executor: true, label: "effect end on a Shield: not played" });
  route("dnd5e.postAttackRollConfiguration", onAttackConfigured, { notify: "DND5ECOMBAT.ResolutionInterrompue", label: "effect end on a two-handed attack: not played" });
}
