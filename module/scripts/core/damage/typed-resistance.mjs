/**
 * Heroes of Faerun F8: a typed Resistance given by a Reaction, before the damage that triggers it lands (`takesDamage`).
 *
 * A declaration is `{ on: "takesDamage", do: [{ type: "use", activity }, { type: "resist", effects: { <damage type>: <effect id>, ... } }] }`:
 * the reactor's own damage is about to be applied; the window opens only if that damage carries one of the types the step names (and the
 * bearer is not already covered for it); the player picks ONE of those types (one button per type); the effect of the item that
 * matches the type is placed on the reactor, and only that one, before the damage is applied, so the very blow that triggered the
 * Reaction is resisted. Pure rules; the window is runtime/damage/typed-resistance.mjs.
 */

import { DAMAGE_TYPES } from "../content/enums.mjs";
import { isId, isObject } from "../content/shared.mjs";

/** The messages of an invalid `effects` map of a `resist` step (none when valid, or when the step has no `effects`). */
export function resistStepErrors(step, at) {
  if ( !("effects" in (step ?? {})) ) return [];
  const map = step.effects;
  if ( !isObject(map) || !Object.keys(map).length ) return [`${at}.effects: { <damage type>: <effect id> }`];
  const errors = Object.entries(map).filter(([type, id]) => !DAMAGE_TYPES.includes(type) || !isId(id))
    .map(([type]) => `${at}.effects.${type}: a damage type and an effect id`);
  for ( const key of Object.keys(step) ) if ( !["type", "effects"].includes(key) ) errors.push(`${at}.${key}: unknown key of "resist" with effects`);
  return errors;
}

/**
 * The damage types of the blow the reactor may take Resistance to: the types of the parts that really deal damage, in the order they
 * come, that the step names and that the bearer neither resists nor is immune to already (a Resistance twice over would halve nothing
 * more, and an immune creature takes nothing).
 * @param {Array<{type: string, value: number}>} parts
 * @param {Record<string, string>} effects
 * @param {{resisted?: Iterable<string>, immune?: Iterable<string>}} [bearer]
 * @returns {string[]}
 */
export function resistableTypes(parts, effects, { resisted=[], immune=[] }={}) {
  const covered = new Set([...resisted, ...immune]);
  const hurts = (parts ?? []).filter(p => !["healing", "temphp"].includes(p.type) && ((Number(p.value) || 0) > 0)).map(p => p.type);
  return [...new Set(hurts)].filter(t => Object.hasOwn(effects ?? {}, t) && !covered.has(t));
}

/**
 * The `{ damage type: effect id }` map of the typed Resistance an activity gives (a `use` of that activity next to a `resist` step with
 * `effects`), or null: the data of such an item carries one effect per type, which must never be placed all at once.
 * @param {object|null|undefined} entry  The item's content entry.
 * @param {string} activityId
 */
export function typedResistEffects(entry, activityId) {
  for ( const d of entry?.triggers ?? [] ) {
    const resist = (d.do ?? []).find(s => (s?.type === "resist") && isObject(s.effects));
    if ( resist && (d.do ?? []).some(s => (s?.type === "use") && (!s.activity || (s.activity === activityId))) ) return resist.effects;
  }
  return null;
}

/**
 * The option the GM itself offered that an answer coming back from a client matches: same activity, same effect id, same type. An answer
 * is data from another machine; anything the GM did not offer places nothing.
 * @param {{used?: string, resistEffect?: string, resistType?: string}|null} answer
 * @param {object[]} options  The options the GM computed (`resistOptions`).
 * @returns {object|null}
 */
export function matchingResistOption(answer, options) {
  if ( !answer?.resistEffect ) return null;
  return (options ?? []).find(o => o.resistEffect && (o.resistEffect === answer.resistEffect) && (o.resistType === answer.resistType)
    && o.activity && (o.activity === answer.used)) ?? null;
}

/**
 * One option per resistable type, from the declaration's option: the button names the type, the option carries the effect to place.
 * @param {object} option           The reaction option the declaration gives (`resistEffects` : the step's map).
 * @param {string[]} types          `resistableTypes`.
 * @param {(type: string) => string} labelOf  The localized name of a damage type.
 * @param {(option: object, type: string) => string} named  The button's text.
 */
export function resistOptions(option, types, labelOf, named) {
  return types.map(type => ({ ...option, label: named(option, labelOf(type)), resistType: type, resistEffect: option.resistEffects[type] }));
}
