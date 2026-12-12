/**
 * Arcana bench C3 (Diviner Foresight): the compendium items that the effects on the scene's actors come from are loaded on each client,
 * so that `originItemOf` (adapter/engine/facts.mjs) finds them synchronously when a roll asks what the effect declares. Loaded at canvas
 * ready, when a token is placed and when an effect is created; an item already loaded is left alone.
 */

import { MODULE_ID } from "../../constants.mjs";
import { packOrigins } from "../../core/effects/pack-origins.mjs";
import { route } from "../router.mjs";

/** The origins an actor's effects name (the source's `origin`, then dnd5e 6's `system.origin`). */
function originsOf(actor) {
  return [...(actor?.effects ?? [])].flatMap(e => [e._source?.origin, e.origin, e.system?.origin?.item, e.system?.origin?.activity]);
}

/** Loads the compendium items among `origins` that are not loaded yet. */
async function load(origins) {
  for ( const uuid of packOrigins(origins) ) {
    if ( fromUuidSync(uuid, { strict: false })?.documentName === "Item" ) continue;
    await fromUuid(uuid).catch(err => console.warn(`${MODULE_ID} | effect origin ${uuid} not loaded`, err));
  }
}

export function registerPackOrigins() {
  const opts = { label: "effect origins not loaded" };
  route("canvasReady", () => load(Array.from(canvas?.scene?.tokens ?? []).flatMap(t => originsOf(t.actor))), opts);
  route("createToken", tokenDoc => load(originsOf(tokenDoc.actor)), opts);
  route("createActiveEffect", effect => load([effect._source?.origin, effect.origin]), opts);
}
