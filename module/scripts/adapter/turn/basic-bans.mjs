/**
 * Bans on a basic action, read from the effects a creature bears: Arcana family 3's `noDash` (the effect of an item forbids the Dash
 * action to its bearer) and Heroes of Faerun lot F8's `noDisengage` (a creature marked by the bearer's Hunter's Mark can't Disengage:
 * the rule sits on the Ranger's FEATURE, the effect on the spell, so it is found through the effect's origin).
 */

import { contentOf, identifierOf } from "../content/content.mjs";
import { originItemOf, isConcentration } from "../engine/facts.mjs";
import { ruleEffectItem } from "./turn.mjs";
import { takesBasic } from "../../core/turn/turn.mjs";

/**
 * The feature of another creature that forbids this one to Disengage: the creature bears an effect of an item (the spell) whose caster
 * carries a feature declaring `noDisengage: { mark: <the spell's identifier> }`.
 * @param {Actor} actor  The creature that wants to Disengage.
 * @returns {Item|null}
 */
export function disengageBanOf(actor) {
  for ( const effect of actor?.appliedEffects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const spell = originItemOf(effect);
    const caster = spell?.actor;
    if ( !caster || (caster === actor) || (isConcentration(effect) && (spell.effects?.size > 0)) ) continue;
    const id = identifierOf(spell).id;
    const feature = caster.items.find(i => contentOf(i).entry?.noDisengage?.mark === id);
    if ( feature ) return feature;
  }
  return null;
}

/**
 * The ban that stops this actor from taking the basic action `kind` ("dash", "disengage"), or null.
 * @returns {{item: Item, text: string}|null}  The item that bans it and the refusal's text key (`Souci.<text>`).
 */
export function basicBanOf(actor, kind) {
  if ( kind === "dash" ) { const item = ruleEffectItem(actor, "noDash"); return item ? { item, text: "noDash" } : null; }
  if ( kind === "disengage" ) { const item = disengageBanOf(actor); return item ? { item, text: "noDisengage" } : null; }
  return null;
}

/** The ban on an activity's use: it takes the Dash (or Disengage) action, by its item's basic action or what the activity declares. */
export function banOfUse(activity, basicKind, declared) {
  for ( const kind of ["dash", "disengage"] ) if ( takesBasic(kind, basicKind, declared) ) { const ban = basicBanOf(activity.actor, kind); if ( ban ) return ban; }
  return null;
}
