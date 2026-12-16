/**
 * Rebuilding an item for the world diagnostic: delete it, then create it again under the same id (dnd5e refuses enchantment effects
 * added to an existing item, so they can only be born with it). What dnd5e drops on the way is put back or refused before anything is
 * written — rules in core/diagnostic/no-loss.mjs.
 */
import { MODULE_ID } from "../../constants.mjs";
import { sleep } from "../shared.mjs";
import { favoritesOf, rebuildBlockers, withFavorites } from "../../core/diagnostic/no-loss.mjs";

/** §456: an item deleted to be created again at once — `leavesEffects` must not run (runtime/effects/leaves.mjs). */
export const replacing = () => ({ [MODULE_ID]: { replacing: true } });

/** Is a concentration effect of this item's actor tied to it (dnd5e `Actor5e#endConcentration`, flag `dnd5e.item`)? */
function concentratesOn(item) {
  const effects = item.actor?.concentration?.effects ?? [];
  return [...effects].some(e => {
    const data = e.getFlag?.("dnd5e", "item") ?? {};
    return (data.id === item.id) || (data.data?._id === item.id);
  });
}

/** Why this item may not be rebuilt now (`rebuildBlockers`): empty when nothing would be lost. */
export function rebuildBlockersOf(item) {
  const castSpells = item.system?.activities?.getByType?.("cast")?.filter(a => a.cachedSpell).length ?? 0;
  return rebuildBlockers({ concentration: concentratesOn(item), castSpells });
}

/** Waits until dnd5e has cleared these favourites (`_clearFavorites`, not awaited by the deletion), at most `maxMs`. */
async function favoritesCleared(actor, itemId, maxMs=3000) {
  for ( let waited = 0; waited < maxMs; waited += 50 ) {
    if ( !favoritesOf(actor._source?.system?.favorites, itemId).length ) return;
    await sleep(50);
  }
}

/**
 * Deletes the item, then creates `data` under the same id in the same place (sheet, token or world). Its favourites, which dnd5e
 * clears on deletion, are put back. The caller checks `rebuildBlockersOf` first.
 * @param {Item} item
 * @param {object} data  Source data of the new item, `_id` equal to the item's.
 * @returns {Promise<void>}
 */
export async function rebuildItem(item, data) {
  const parent = item.parent;
  if ( !parent ) {
    await item.delete(replacing());
    await Item.implementation.create(data, { keepId: true });
    return;
  }
  const favorites = favoritesOf(parent._source?.system?.favorites, item.id);
  await parent.deleteEmbeddedDocuments("Item", [item.id], replacing());
  if ( favorites.length ) await favoritesCleared(parent, item.id);
  await parent.createEmbeddedDocuments("Item", [data], { keepId: true });
  const back = favorites.length ? withFavorites(parent._source?.system?.favorites, favorites) : null;
  if ( back ) await parent.update({ "system.favorites": back });
}
