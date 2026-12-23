/**
 * What the engine notes on a summoned token belongs to that token alone. « Assign Token » copies the whole token, flags included, into its
 * actor's prototype, and dnd5e reuses that actor for the next summons (`fetchExisting`): each would then pass for an object already placed,
 * held by a concentration long gone, or already past its time.
 */

import { MODULE_ID } from "../../constants.mjs";

/** Written on the token once it is there. */
const PLACED = ["object", "createdTurn", "transposedTurn", "summonedBy", "endsSpell", "endsAtZero", "expiresAt", "pulseDamage", "pulseCounted", "stoppedOn"];

/** Written by the cast itself, in the data the token is made from. */
const CAST = ["summonItem", "vanilla"];

function drop(data, keys) {
  const flags = data?.flags?.[MODULE_ID];
  if ( flags ) for ( const key of keys ) delete flags[key];
}

/** `dnd5e.summonToken`: the data of a token about to be summoned, the cast's own flags in it. */
export const freshSummon = tokenData => drop(tokenData, PLACED);

/** `preUpdateActor`: a prototype token about to be written. */
export const cleanPrototype = changes => drop(changes?.prototypeToken, [...PLACED, ...CAST]);
