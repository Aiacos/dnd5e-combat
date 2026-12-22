/**
 * Issue #172, Elemental Attunement (content key `attunedStrike`): what the enchantment the feature places on itself gives the bearer's
 * Unarmed Strikes while it is on (dnd5e deletes it when it ends: runtime/spells/enchant.mjs, runtime/effects/endings.mjs).
 */

import { CONTENT } from "../../content/index.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { lengthIn } from "../movement/units.mjs";

/** Is this item such a feature? True at every automation level: how dnd5e enchants it is not an automation of the Core. */
export const isAttunement = item => !!item && !!CONTENT[identifierOf(item).id]?.attunedStrike;

/** The attunement of this actor that is on, `{ item, rule }`, or null. */
export function attunementOf(actor) {
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.attunedStrike;
    if ( rule && item.effects.some(e => e.isAppliedEnchantment && !e.disabled) ) return { item, rule };
  }
  return null;
}

/**
 * A reach once the attunement is counted; unchanged without it. Every activity of the Unarmed Strike item is one (its attack, and Grapple and
 * Shove: reading of 2026-12-22, the text says "when you make an Unarmed Strike" — for the attack alone, add `activity.type === "attack"`).
 * @param {{actor: Actor, item: Item}} activity
 * @param {{value: number|null, units?: string}} range   No value: 5 feet.
 */
export function attunedReach(activity, range) {
  if ( !activity?.item || (identifierOf(activity.item).id !== "unarmed-strike") ) return range;
  const extra = attunementOf(activity.actor)?.rule.reach;
  if ( !extra ) return range;
  const units = range.units || "ft";
  return { ...range, units, value: (range.value ?? lengthIn(5, "ft", units)) + lengthIn(extra.value, extra.units, units) };
}
