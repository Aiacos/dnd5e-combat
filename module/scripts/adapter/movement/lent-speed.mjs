/**
 * The Speeds the engine lends: the change that carries one, and the Speed of the Flying condition (runtime/movement/flying-status.mjs).
 *
 * dnd5e prepares a Speed from its raw value, then applies the reductions (Exhaustion…), the bonus and the multiplier to every Speed
 * (data/actor/templates/attributes.mjs `prepareMovement`): a lent Speed is therefore written from the BASE walking Speed. Written from
 * the prepared one, it would get them all twice, and would keep the penalty of the moment it was lent.
 */

import { MODULE_ID } from "../../constants.mjs";
import { lengthIn } from "./units.mjs";

/** On an effect: the Fly Speed the engine wrote into it because it carries the Flying condition. */
export const FLYING_FLAG = "flyingSpeed";
const FLY_KEY = /^system\.attributes\.movement\.(speeds\.)?fly$/;

/** The actor's base Speed: its sheet's, else its species', else the prepared one. */
export function baseWalkOf(actor) {
  const movement = actor?.system?.attributes?.movement ?? {};
  const source = actor?._source?.system?.attributes?.movement ?? {};
  return Number(source.speeds?.walk ?? source.walk) || Number(movement.fromSpecies?.walk) || Number(movement.speeds?.walk ?? movement.walk) || 0;
}

/** The change that lends a Speed equal to the base walking Speed (30 ft if the creature has none, in its sheet's unit). */
export function lentSpeedChange(actor, speed) {
  const walk = baseWalkOf(actor) || lengthIn(30, "ft", actor.system?.attributes?.movement?.units);
  return { key: `system.attributes.movement.${speed}`, value: String(walk), type: "upgrade", phase: "initial" };
}

/**
 * Does the creature fly by itself (its sheet or its species)? Only that Fly Speed is sure to last: one lent by the token HUD, a spell
 * or another effect may end before the condition. The sheet's value may be a formula.
 */
function fliesByItself(actor) {
  const source = actor._source?.system?.attributes?.movement ?? {};
  return [source.speeds?.fly ?? source.fly, actor.system?.attributes?.movement?.fromSpecies?.fly].some(v => !!v && (Number(v) !== 0));
}

/** The creature an effect applies its condition to: its actor, or the bearer of the item that passes it on (not an enchantment). */
function bearerOf(effect) {
  const parent = effect.parent;
  const passedOn = (parent?.documentName === "Item") && (effect.transfer !== false) && (effect.type !== "enchantment");
  const actor = passedOn ? parent.parent : parent;
  return ((actor?.documentName === "Actor") && (actor.system?.isCreature !== false)) ? actor : null;
}

/**
 * What an effect about to be written must hold for its Flying condition: its changes, with the lent Fly Speed added, rewritten or taken
 * out, and the flag that marks that Speed. Null: nothing to write. No Speed for a creature that flies by itself, nor in an effect that
 * sets a Fly Speed of its own (a broom).
 * @param {ActiveEffect} effect
 * @param {{ statuses?: Iterable<string>, changes?: object[] }} [next]  What the write puts in place of the effect's own.
 * @returns {{ changes: object[], lent: string|null }|null}
 */
export function flyingConditionWrite(effect, { statuses=effect.statuses, changes=effect._source.system?.changes ?? [] }={}) {
  const before = effect._source.flags?.[MODULE_ID]?.[FLYING_FLAG] ?? null;
  const flying = [...(statuses ?? [])].includes("flying");
  if ( !flying && !before ) return null;
  const actor = bearerOf(effect);
  // An item on nobody keeps what it holds: it is written again for its next bearer.
  if ( !actor ) return null;
  const own = before ? changes.filter(c => !(FLY_KEY.test(c.key) && (c.type === "upgrade") && (String(c.value) === before))) : [...changes];
  const lend = flying && !fliesByItself(actor) && !own.some(c => FLY_KEY.test(c.key));
  const change = lend ? lentSpeedChange(actor, "fly") : null;
  if ( (change?.value ?? null) === before ) return null;
  return { changes: change ? [...own, change] : own, lent: change?.value ?? null };
}
