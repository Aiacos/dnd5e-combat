/**
 * F2: the level a spell was cast at, read on the effect it placed, for a spell that holds no concentration (Syluné's Viper: the Bite is
 * played later, with no slot). dnd5e writes the cast level on the effect an activity places (`flags.dnd5e.scaling`, effect-application.mjs
 * `_prepareEffectData`), the Core's own placement keeps it (adapter/effects/traces.mjs); a later use of the spell recomputes it from the
 * proposed slot and loses it (core/engine/usage.mjs, `followUpScaling`).
 */

import { originItemOf } from "../engine/facts.mjs";

/**
 * @param {Item} item  The spell, on its actor.
 * @returns {number|undefined} The highest scaling written on an active effect of this actor that this item placed, or undefined.
 */
export function heldEffectScaling(item) {
  let best;
  for ( const effect of item?.actor?.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed || (effect.statuses?.has?.("concentrating")) ) continue;
    const scaling = Number(effect.getFlag?.("dnd5e", "scaling"));
    if ( !(scaling > 0) || (originItemOf(effect)?.uuid !== item.uuid) ) continue;
    if ( (best === undefined) || (scaling > best) ) best = scaling;
  }
  return best;
}
