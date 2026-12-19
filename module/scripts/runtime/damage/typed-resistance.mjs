/**
 * Heroes of Faerun F8: the window of a Reaction that gives Resistance to the type of the damage the creature is about to take (core/damage/
 * typed-resistance.mjs). Called by `askOwnDamageReactions` (runtime/engine/reactions.mjs), at the `takesDamage` moment, active GM.
 */

import { resistableTypes, resistOptions } from "../../core/damage/typed-resistance.mjs";
import { hurtsWith } from "../../core/summons/summon-source.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { usageLimitProblems } from "../../adapter/turn/limits.mjs";
import { log, loc, notice } from "../shared.mjs";

const typeLabel = type => CONFIG.DND5E?.damageTypes?.[type]?.label ?? type;

/**
 * The options of the `takesDamage` window: the reductions that fit the damage (as before), and for a Reaction that gives a typed Resistance
 * one button per type the blow carries that the bearer is not covered for.
 * @param {object[]} options     The reaction options the declarations give.
 * @param {Array<{type: string, value: number}>} rolled   The damage about to be applied.
 * @param {Actor} actor          The creature about to take it.
 * @returns {object[]}
 */
export function ownDamageOptions(options, rolled, actor) {
  const traits = actor?.system?.traits ?? {};
  const bearer = { resisted: traits.dr?.value ?? [], immune: traits.di?.value ?? [] };
  return options.flatMap(o => {
    if ( o.resistEffects ) {
      // The Reaction's own rule (`whileEffect`: the spell still on the bearer) holds here too: no spell, nothing to offer.
      const activity = o.activity ? fromUuidSync(o.activity, { strict: false }) : null;
      if ( activity && usageLimitProblems(activity, { inCombat: false, ownTurn: true }).issues.includes("needsEffect") ) return [];
      return resistOptions(o, resistableTypes(rolled, o.resistEffects, bearer), typeLabel,
        (option, type) => loc("ReactionResistType", { name: option.name, type }));
    }
    return (o.reduce && hurtsWith(rolled, o.damageTypes)) ? [o] : [];
  });
}

/**
 * The answer is a typed Resistance: the effect of the item that matches the chosen type is placed on the reactor, and only that one,
 * before the damage is applied (dnd5e then resists the very blow that triggered the Reaction). The damage is not touched.
 * @returns {Promise<{rolled: object[], reduced: number, by: string}>}
 */
export async function grantTypedResistance(token, answer, rolled) {
  const item = answer.used ? (await fromUuid(answer.used))?.item : null;
  const placed = item ? await placeItemEffect(item, answer.resistEffect, token.actor) : null;
  if ( placed ) {
    log(`${token.name} reacts (${answer.name}): Resistance to ${answer.resistType} before the damage lands`);
    notice(token, { key: "Retour.Resistance", data: { item: answer.name ?? "", type: typeLabel(answer.resistType) } }, "gain", { all: true });
  }
  else log(`${token.name}: ${answer.name}, the effect of ${answer.resistType} was not found, no Resistance placed`);
  return { rolled, reduced: 0, by: answer.name ?? "" };
}
