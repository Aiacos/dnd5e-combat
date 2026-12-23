/**
 * What the engine notes on a token belongs to that token alone: it is a placed object, a ridden steed, banished, climbing, held by a
 * concentration. « Assign Token » copies the whole token, flags included, into its actor's prototype, and dnd5e reuses that actor for the
 * next summons (`fetchExisting`). So a prototype keeps only what the GM chose for the creature, and a new summon only that and what its
 * own cast wrote: two lists of what stays, a new note is left out by itself.
 */

import { MODULE_ID } from "../../constants.mjs";

/** The GM's choices for the creature. */
const CHOSEN = ["faction", "stance", "notCombatant", "coneAngle"];

/** Written by a cast in the data of the token it is about to make (`dnd5e.preSummonToken`, `tokenUpdates`). */
const CAST = ["summonItem", "vanilla", "noBody"];

const flagsOf = data => data?.flags?.[MODULE_ID] ?? {};

/** `dnd5e.preSummonToken`: what a former cast left in the prototype and this one has not written is overridden. */
export function overrideFormerCast({ actor, tokenUpdates }) {
  for ( const key of CAST ) {
    const path = `flags.${MODULE_ID}.${key}`;
    if ( (flagsOf(actor?.prototypeToken)[key] ?? null) !== null ) tokenUpdates[path] ??= null;
  }
}

/** `dnd5e.summonToken`: the data of the token about to be made, the prototype's flags and the cast's own in it; what was overridden goes. */
export function freshSummon(tokenData) {
  const flags = flagsOf(tokenData);
  for ( const key of Object.keys(flags) ) if ( (flags[key] === null) || (!CHOSEN.includes(key) && !CAST.includes(key)) ) delete flags[key];
}

/** Takes out of an actor's prototype the marks of the token it was assigned from. */
export async function cleanPrototype(actor) {
  const stale = Object.entries(flagsOf(actor.prototypeToken)).filter(([key, value]) => !CHOSEN.includes(key) && ((value ?? null) !== null));
  if ( !stale.length ) return;
  await actor.update(Object.fromEntries(stale.map(([key]) => [`prototypeToken.flags.${MODULE_ID}.${key}`, new foundry.data.operators.ForcedDeletion()])));
}
