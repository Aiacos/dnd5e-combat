/**
 * Heroes of Faerun F8: the window of a Reaction that gives Resistance to the type of the damage the creature is about to take (core/damage/
 * typed-resistance.mjs). Called by `askOwnDamageReactions` (runtime/engine/reactions.mjs), at the `takesDamage` moment, active GM.
 */

import { MODULE_ID } from "../../constants.mjs";
import { resistableTypes, resistOptions, matchingResistOption, typedResistEffects } from "../../core/damage/typed-resistance.mjs";
import { hurtsWith } from "../../core/summons/summon-source.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { usageLimitProblems } from "../../adapter/turn/limits.mjs";
import { log, loc, notice } from "../shared.mjs";
import { route } from "../router.mjs";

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
      const types = resistableTypes(rolled, o.resistEffects, bearer);
      const dropped = resistableTypes(rolled, o.resistEffects).filter(t => !types.includes(t));
      if ( dropped.length ) log(`${actor.name}: ${o.name} not offered for ${dropped.join(", ")}: already resistant or immune`);
      return resistOptions(o, types, typeLabel,
        (option, type) => loc("ReactionResistType", { name: option.name, type }));
    }
    return (o.reduce && hurtsWith(rolled, o.damageTypes)) ? [o] : [];
  });
}

/**
 * The answer is a typed Resistance: the effect of the item that matches the chosen type is placed on the reactor, and only that one,
 * before the damage is applied (dnd5e then resists the very blow that triggered the Reaction). The damage is not touched.
 * @param {object[]} options  The options the GM offered: an answer that matches none of them places nothing (null).
 * @returns {Promise<{rolled: object[], reduced: number, by: string}|null>}
 */
export async function grantTypedResistance(token, answer, rolled, options) {
  // The answer comes from another client: only what the GM offered is granted, and the item is the one of OUR option, never the answer's.
  const offered = matchingResistOption(answer, options);
  if ( !offered ) {
    log(`${token.name}: a typed Resistance answer (${answer?.resistType ?? "?"}) was not among the options offered, nothing placed`);
    return null;
  }
  const item = (await fromUuid(offered.activity))?.item;
  const placed = (item && (item.actor === token.actor)) ? await placeItemEffect(item, offered.resistEffect, token.actor) : null;
  if ( placed ) {
    log(`${token.name} reacts (${answer.name}): Resistance to ${answer.resistType} before the damage lands`);
    notice(token, { key: "Retour.Resistance", data: { item: answer.name ?? "", type: typeLabel(answer.resistType) } }, "gain", { all: true });
  }
  else log(`${token.name}: ${answer.name}, the effect of ${answer.resistType} was not found, no Resistance placed`);
  return { rolled, reduced: 0, by: answer.name ?? "" };
}

/**
 * The Reaction used BY HAND (no damage in flight, no reaction flag on its card): the data carries one effect per type and none is placed
 * by the card, so the user chooses the type (one button per type of the declaration) and only that effect is placed. Closing the
 * question places nothing; the use itself (the sphere, the action) has been spent as the card says.
 */
const asked = new Set();   // card ids already handled: a use is answered once

async function onUsedByHand(activity, usageConfig, results) {
  const item = activity?.item;
  const actor = item?.actor;
  const effects = typedResistEffects(contentOf(item).entry, activity.id);
  if ( !effects || !results?.message || results.message.getFlag?.(MODULE_ID, "reaction") || !actor?.isOwner ) return;
  if ( asked.has(results.message.id) ) return;
  asked.add(results.message.id);
  const before = Number(item.system.uses?.spent) || 0;
  const options = Object.keys(effects).map(type => ({ id: type, label: typeLabel(type) }));
  const answer = await askChoice(actor, { actor: actor.uuid, item: item.name, options });
  const type = answer?.id;
  if ( !type || !Object.hasOwn(effects, type) ) {
    // The question was closed: the use is cancelled, so what it spent is given back. The spend can land after the hook returns
    // (the card is finalised first): wait briefly for it to show, never give back what was not spent.
    for ( let i = 0; (i < 20) && ((Number(item.system.uses?.spent) || 0) <= before); i++ ) await new Promise(resolve => setTimeout(resolve, 250));
    const cost = activity.consumption?.targets?.find(t => (t.type === "itemUses") && !t.target);
    const spent = Number(item.system.uses?.spent) || 0;
    if ( (usageConfig?.consume !== false) && Number.isInteger(Number(cost?.value)) && (Number(cost.value) > 0) && (spent > 0) ) {
      await item.update({ "system.uses.spent": Math.max(0, spent - Number(cost.value)) });
      log(`${actor.name}: ${item.name} used by hand, the question was closed: the use is given back`);
    }
    return;
  }
  if ( await placeItemEffect(item, effects[type], actor) ) log(`${actor.name}: ${item.name} used by hand, Resistance to ${type} placed`);
}

export function registerTypedResistance() {
  route("dnd5e.postUseActivity", (activity, usageConfig, results) => onUsedByHand(activity, usageConfig, results),
    { label: "typed Resistance used by hand: not asked" });
}
