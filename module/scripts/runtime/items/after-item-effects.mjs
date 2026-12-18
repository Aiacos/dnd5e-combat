/**
 * The effects of the activity an `afterItem` answer used, placed by the GM on the creatures it was used on: what dnd5e leaves to the card for
 * a check, a teleport or a utility (core/items/after-item.mjs, `places`; the ally of `ally`).
 */

import { placeItemEffect, placeRemoteEffect } from "../../adapter/effects/effects.mjs";
import { log } from "../shared.mjs";

/**
 * @param {Item} item
 * @param {{activity: string, tokens: string[]}} accepted  The creatures the GM validated.
 * @param {{flags?: object}} [options]  Flags of the engine written on each effect placed.
 * @returns {Promise<ActiveEffect[]>}  The effects placed.
 */
export async function placeEffectsOf(item, accepted, { flags=null }={}) {
  const activity = item.system.activities?.get(accepted.activity);
  const done = [];
  for ( const uuid of accepted.tokens ) {
    const target = fromUuidSync(uuid, { strict: false })?.actor;
    for ( const ref of Array.from(activity?.effects ?? []) ) {
      const id = ref._id ?? ref.id;
      // An effect of the item, or a compendium effect the activity points to (dnd5e 6.1 « remote » effect: the common Invisible).
      const placed = !target ? null : (ref.uuid ? await placeRemoteEffect(item, ref.uuid, target, { flags }) : (id ? await placeItemEffect(item, id, target, { flags }) : null));
      if ( placed ) { log(`${item.name}: "${placed.name}" placed on ${target.name}`); done.push(placed); }
    }
  }
  return done;
}
