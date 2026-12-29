/**
 * Breaking free by a check (SPEC §16.54): the Restrained effects of an actor whose origin item writes the escape check
 * in its text (core/effects/escape.mjs). The DC is computed on the creature that placed the restraint (`@attributes.spell.dc`
 * of the caster, `@abilities.str.dc` or `@skills.ath.passive` of the monster), by dnd5e's `simplifyBonus` like the auras.
 */

import { parseEscapeCheck, declaredEscapeCheck, escapableStatuses } from "../../core/effects/escape.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { englishDescription } from "../monsters/multiattack.mjs";

/**
 * The escape check an item writes, or null.
 * @param {Item5e} item
 * @param {string|null} [activityId]  Id of the activity that placed the effect: a declared check may give it its own DC.
 */
export function escapeCheckOf(item, activityId=null) {
  if ( !item ) return null;
  // A check the content declares comes first: the item's text gives it without an enricher (Chain, Rope), or its only roll
  // link is another check (a trap's detection).
  const declared = declaredEscapeCheck(contentOf(item).entry, activityId);
  if ( declared ) return declared;
  // A spell writes its check "against your spell save DC": absent a DC in the enricher (imported texts), that one.
  const known = { abilities: Object.keys(CONFIG.DND5E?.abilities ?? {}), skills: Object.keys(CONFIG.DND5E?.skills ?? {}),
    defaultDc: (item.type === "spell") ? "@attributes.spell.dc" : null };
  return parseEscapeCheck(englishDescription(item), known) ?? parseEscapeCheck(item.system?.description?.value, known);
}

/**
 * Faerun F8 (Street Justice, Sturdy Knot): the Proficiency Bonus the binder adds to the escape DC of the Chain, Rope or Manacles he used.
 * The binder is the owner of the item the restraint comes from; 0 for another item or a binder without the feature.
 */
export function knotBonusOf(item) {
  if ( !["chain", "rope", "manacles"].includes(identifierOf(item ?? {}).id) ) return 0;
  const owner = item.actor;
  if ( !Array.from(owner?.items ?? []).some(i => contentOf(i).entry?.sturdyKnot === true) ) return 0;
  return Number(owner.system?.attributes?.prof) || 0;
}

/** Does the item place Restrained (one of its effects)? For the badge: a written escape check only counts there. */
export const restrainsWith = item => (item?.effects ?? []).some(e => escapableStatuses(Array.from(e.statuses ?? [])));

/** The id of the activity that placed this effect, when the effect says it (dnd5e writes `system.origin.activity`), or null. */
export function placingActivityOf(effect) {
  const uuid = String(effect?.system?.origin?.activity ?? "");
  return uuid ? (uuid.split(".").at(-1) || null) : null;
}

/** The DC of an escape check, evaluated on the actor that carries the origin item. null if unreadable. */
export function dcOf(check, item) {
  const n = Number(check.dc);
  if ( Number.isFinite(n) ) return n;
  const data = item.actor?.getRollData?.() ?? {};
  const value = Number(dnd5e.utils.simplifyBonus(check.dc, data));
  return (Number.isFinite(value) && (value > 0)) ? value : null;
}

/**
 * The restraints the actor can free itself from with a check.
 * @returns {Array<{effect: ActiveEffect, item: Item5e, ability: string|null, skill: string|null, dc: number}>}
 */
export function escapableRestraintsOf(actor) {
  const out = [];
  for ( const effect of actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed || !escapableStatuses(Array.from(effect.statuses ?? [])) ) continue;
    const item = originItemOf(effect);
    const check = escapeCheckOf(item, placingActivityOf(effect));
    const dc = check ? dcOf(check, item) : null;
    if ( dc !== null ) out.push({ effect, item, ability: check.ability, skill: check.skill, dc: dc + knotBonusOf(item) });
  }
  return out;
}
