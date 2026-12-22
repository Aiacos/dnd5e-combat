/**
 * The item a summoned token comes from: dnd5e notes its uuid on the summoned actor (`flags.dnd5e.summon.origin`). That item may be gone right
 * after the summoning: dnd5e deletes a scroll read to the last one, with the copy of the spell it cast. Such an item is then copied on
 * the token as it is summoned (`flags.dnd5e-combat.summonItem`), and read again from there as an item of its summoner: the object stays
 * his to command, within the spell's range, tied to his concentration.
 */

import { MODULE_ID } from "../../constants.mjs";
import { hasVanillaFlag } from "../table/vanilla-state.mjs";

const KEPT = "summonItem";

/** The items rebuilt from their copy, one per token: `{ actor, item }`. */
const rebuilt = new WeakMap();

/** Can this item disappear while what it summoned stays? A consumable, the copy of a spell another item casts, an item already gone. */
const mayVanish = item => (item.type === "consumable") || !!item.getFlag("dnd5e", "cachedFor") || !item.actor?.items.has(item.id);

/** `dnd5e.preSummonToken`: `config.tokenUpdates` takes the copy to the token about to be created. */
export function keepSummonItem(activity, config) {
  const item = activity?.item;
  if ( item?.actor && mayVanish(item) ) config.tokenUpdates[`flags.${MODULE_ID}.${KEPT}`] = item.toObject();
}

function keptItemOf(tokenDoc, uuid) {
  const data = tokenDoc.flags?.[MODULE_ID]?.[KEPT];
  const at = uuid.lastIndexOf(".Item.");
  const actor = (data && (at > 0)) ? fromUuidSync(uuid.slice(0, at), { strict: false }) : null;
  if ( !actor ) return null;
  const known = rebuilt.get(tokenDoc);
  if ( known?.actor === actor ) return known.item;
  const item = new Item.implementation(foundry.utils.deepClone(data), { parent: actor });
  rebuilt.set(tokenDoc, { actor, item });
  return item;
}

/** The item that summoned this token, whoever plays its rules, or null. */
export function placingItemOf(tokenDoc) {
  const uuid = tokenDoc?.actor?.getFlag?.("dnd5e", "summon.origin");
  return uuid ? (fromUuidSync(uuid, { strict: false }) ?? keptItemOf(tokenDoc, uuid)) : null;
}

/** The item whose rules DAS plays for this summoned token; null too for a token placed by a cast « without DAS » (SUI-83). */
export const summonItemOf = tokenDoc => (hasVanillaFlag(tokenDoc) ? null : placingItemOf(tokenDoc));
