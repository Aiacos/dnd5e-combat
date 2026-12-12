/**
 * Spells cast without some of their components (content key `spellComponents`, Arcana lot 6): the rules the caster carries, and what
 * they waive for one cast. Pure decisions in core/spells/components.mjs.
 *
 *  - Slot: dnd5e's `activity.requiresSpellSlot` (a leveled spell of a slot-using method) and the activity's own `consumption.spellSlot`,
 *    unless this use turned it off (`usageConfig.consume.spellSlot === false`: a free cast, a granted spell cast at will).
 *  - Granted spell: dnd5e marks it `flags.dnd5e.advancementOrigin` = "<item id>.<advancement id>" (advancement.mjs).
 *  - An equipment item (ring, trophy) counts only worn, and attuned when it requires it (`wornOrNotEquipment`).
 */

import { contentOf } from "../content/content.mjs";
import { isSpellCast } from "../items/scrolls.mjs";
import { wornOrNotEquipment } from "../engine/triggers.mjs";
import { waivedComponents, castsAtWill } from "../../core/spells/components.mjs";

/** The `spellComponents` rules of the actor's items, each with the id of its item. */
export function componentRulesOf(actor) {
  const out = [];
  for ( const item of actor?.items ?? [] ) {
    const declared = contentOf(item).entry?.spellComponents;
    if ( !declared || !wornOrNotEquipment(item) ) continue;
    for ( const rule of [declared].flat() ) out.push({ ...rule, itemId: item.id });
  }
  return out;
}

/** The facts of a cast that the rules read: school, slot, advancement origin, a Material component with a cost (or consumed). */
export function castFactsOf(activity, usageConfig=null) {
  const item = activity?.item;
  const slot = !!activity?.requiresSpellSlot && (activity?.consumption?.spellSlot !== false)
    && (usageConfig?.consume?.spellSlot !== false) && (usageConfig?.consume !== false);
  const materials = item?.system?.materials ?? {};
  return { school: item?.system?.school ?? null, slot, origin: item?.getFlag?.("dnd5e", "advancementOrigin") ?? null,
    costlyMaterial: (Number(materials.cost) > 0) || !!materials.consumed };
}

/** The components waived for this use of a spell (a Set, empty when none, or when the use casts no spell). */
export function waivedFor(activity, usageConfig=null) {
  if ( !activity?.actor || !isSpellCast(activity.item) ) return new Set();
  const rules = componentRulesOf(activity.actor);
  return rules.length ? waivedComponents(rules, castFactsOf(activity, usageConfig)) : new Set();
}

/** Is this spell one the caster casts at will (granted with `atWill`)? */
export function atWillCast(activity) {
  if ( !activity?.actor || (activity.item?.type !== "spell") ) return false;
  const rules = componentRulesOf(activity.actor);
  return rules.length ? castsAtWill(rules, castFactsOf(activity)) : false;
}
