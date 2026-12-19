/**
 * F8: a cover that is a floor, not the whole answer (item key `coverFloor`: the effects of the item whose cover status means "at least this
 * cover"). A cover condition on a creature replaces the calculation (§624); one given by such an effect does not: the cover is the stronger
 * of the two (core/attack/cover.mjs, `coverWithFloor`). A condition set by hand, or by any other effect, keeps its meaning (it replaces).
 */

import { statusCoverOf } from "../../core/attack/cover.mjs";
import { contentOf } from "../content/content.mjs";

/** Whether an effect on the actor is one its item declares a floor (the effect it was copied from is listed in `coverFloor`). */
function isFloorEffect(effect) {
  const source = effect._stats?.duplicateSource ?? effect._stats?.compendiumSource ?? "";
  const item = effect.origin ? fromUuidSync(effect.origin) : null;
  const ids = item?.documentName === "Item" ? contentOf(item).entry?.coverFloor : null;
  return !!ids && ids.includes(source.split(".").pop());
}

/** The cover statuses the actor owes to floor effects and to every other effect. */
function split(actor) {
  const floor = new Set();
  const others = new Set();
  for ( const effect of actor?.appliedEffects ?? [] ) for ( const s of effect.statuses ?? [] ) (isFloorEffect(effect) ? floor : others).add(s);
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
