/**
 * Se libérer par un test (SPEC §16.54) : les effets d'Entravé d'un acteur dont l'item d'origine écrit le test d'évasion
 * dans son texte (core/effects/escape.mjs). Le DD se calcule sur la créature qui a posé l'entrave (`@attributes.spell.dc` du
 * lanceur, `@abilities.str.dc` ou `@skills.ath.passive` du monstre), par `simplifyBonus` de dnd5e comme les auras.
 */

import { parseEscapeCheck, declaredEscapeCheck, escapableStatuses } from "../../core/effects/escape.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { englishDescription } from "../monsters/multiattack.mjs";

/**
 * Le test d'évasion qu'écrit un item, ou null.
 * @param {Item5e} item
 * @param {string|null} [activityId]  Id of the activity that placed the effect: a declared check may give it its own DC.
 */
export function escapeCheckOf(item, activityId=null) {
  if ( !item ) return null;
  // A check the content declares comes first: the item's text gives it without an enricher (Chain, Rope), or its only roll
  // link is another check (a trap's detection).
  const declared = declaredEscapeCheck(contentOf(item).entry, activityId);
  if ( declared ) return declared;
  // Un sort écrit son test « contre votre DD de sauvegarde des sorts » : à défaut de DD dans l'enrichisseur (textes importés), celui-là.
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

/** L'item pose-t-il Entravé (un de ses effets) ? Pour la pastille : un test d'évasion écrit ne vaut que là. */
export const restrainsWith = item => (item?.effects ?? []).some(e => escapableStatuses(Array.from(e.statuses ?? [])));

/** The id of the activity that placed this effect, when the effect says it (dnd5e writes `system.origin.activity`), or null. */
export function placingActivityOf(effect) {
  const uuid = String(effect?.system?.origin?.activity ?? "");
  return uuid ? (uuid.split(".").at(-1) || null) : null;
}

/** Le DD d'un test d'évasion, évalué sur l'acteur qui porte l'item d'origine. null si illisible. */
export function dcOf(check, item) {
  const n = Number(check.dc);
  if ( Number.isFinite(n) ) return n;
  const data = item.actor?.getRollData?.() ?? {};
  const value = Number(dnd5e.utils.simplifyBonus(check.dc, data));
  return (Number.isFinite(value) && (value > 0)) ? value : null;
}

/**
 * Les entraves dont l'acteur peut se libérer par un test.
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
