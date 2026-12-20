/**
 * Heroes of Faerun F8, lot B1 (Tyro of the Gauntlet, Vigilant): « when you take the Ready action, the next attack roll made against you
 * has Disadvantage before the start of your next turn ». Content key `onReady: { effect }`: taking the Ready action places that effect of
 * the item on the creature (the declaration reads it at the attack roll and uses it up; `effectEnds` ends it at the start of its next turn).
 * Runs on the client that took the action (it owns the actor).
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { log } from "../shared.mjs";

/** @param {Actor5e} actor  The creature that took the Ready action. */
export async function placeReadyEffects(actor) {
  for ( const item of Array.from(actor?.items ?? []) ) {
    const rule = contentOf(item).entry?.onReady;
    if ( !rule || (item.system?.equipped === false) ) continue;
    if ( await placeItemEffect(item, rule.effect, actor) ) log(`${item.name}: ${actor.name} readies an action, the effect is placed`);
  }
}
