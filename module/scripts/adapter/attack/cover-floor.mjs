/**
 * F8: a cover that is a floor, not the whole answer (item key `coverFloor`: the effects of the item whose cover status means "at least this
 * cover"). A cover condition on a creature replaces the calculation (§624); one given by such an effect does not: the cover is the stronger
 * of the two (core/attack/cover.mjs, `coverWithFloor`). A condition set by hand, or by any other effect, keeps its meaning (it replaces).
 */

import { statusCoverOf, coverWithFloor } from "../../core/attack/cover.mjs";
import { contentOf } from "../content/content.mjs";

/** Whether an effect on the actor is one its item declares a floor (the effect it was copied from is listed in `coverFloor`). */
function isFloorEffect(effect) {
  const source = effect._stats?.duplicateSource ?? effect._stats?.compendiumSource ?? "";
  // `strict: false`: an origin inside an embedded compendium document (`Compendium.….Actor.X.Item.Y`) throws in V14 otherwise.
  const item = effect.origin ? fromUuidSync(effect.origin, { strict: false }) : null;
  const ids = item?.documentName === "Item" ? contentOf(item).entry?.coverFloor : null;
  return !!ids && ids.includes(source.split(".").pop());
}

/** The cover statuses the actor owes to floor effects and to every other effect (effects with no cover status are not looked at). */
function split(actor) {
  const floor = new Set();
  const others = new Set();
  for ( const effect of actor?.appliedEffects ?? [] ) {
    const covers = Array.from(effect.statuses ?? []).filter(s => statusCoverOf(new Set([s])));
    if ( !covers.length ) continue;
    for ( const s of covers ) (isFloorEffect(effect) ? floor : others).add(s);
  }
  return { floor, others };
}

/**
 * The cover degree the actor has as a floor, or null. Nothing when another effect or a hand-set condition also gives a cover (that
 * condition replaces the calculation as it always did).
 * @param {Actor|null|undefined} actor
 */
export function coverFloorOf(actor) {
  if ( !actor?.appliedEffects?.length ) return null;
  const { floor, others } = split(actor);
  return statusCoverOf(others) ? null : statusCoverOf(floor);
}

/** What dnd5e already holds in the sheet's AC for a cover condition (nothing when the AC is overridden). */
export function coverInAc(actor) {
  return Number.isFinite(actor?.system?.attributes?.ac?.override) ? 0 : actor?.coverBonus;
}

/** The cover the floor alone gives the actor (`null`: no floor), for what has no origin point to judge a cover from (a save against an area). */
export function floorCover(actor) {
  const floor = coverFloorOf(actor);
  return floor ? coverWithFloor(null, floor, coverInAc(actor)) : null;
}
