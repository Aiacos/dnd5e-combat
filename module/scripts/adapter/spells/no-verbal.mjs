/**
 * Heroes of Faerun F8 C, Boon of Revelry (Make Them Sing): a creature charmed by the boon bearer's Irresistible Dance can't cast a spell that
 * has a Verbal component. Rule `effectNoVerbal: { item, effect }` on the boon: the effect `effect` of the item `item` (an identifier) that the
 * BEARER of the boon cast. Read on the effects the caster carries (`originItemOf`: the spell's item, whose actor carries the boon). A spell
 * cast with no Verbal component (Subtle Spell, a waived component) is not refused (Q2, reading B: the same reading of the components as Silence).
 */

import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../engine/facts.mjs";
import { castsVerbal } from "../effects/conditions.mjs";
import { isSpellCast } from "../items/scrolls.mjs";

/**
 * The boon item that forbids this cast, or null.
 * @param {Activity} activity
 */
export function noVerbalBoonOf(activity) {
  const actor = activity?.actor;
  if ( !actor || !isSpellCast(activity.item) || !castsVerbal(activity) ) return null;
  for ( const effect of actor.effects ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const origin = originItemOf(effect);
    const placer = origin?.actor;
    if ( !placer || (placer === actor) ) continue;
    for ( const boon of placer.items ) {
      const rule = contentOf(boon).entry?.effectNoVerbal;
      if ( rule && (identifierOf(origin).id === rule.item) && comesFromItemEffect(effect, rule.effect) ) return boon;
    }
  }
  return null;
}
