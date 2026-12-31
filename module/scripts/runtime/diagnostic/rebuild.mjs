/**
 * Rebuilding an item for the world diagnostic: delete it, then create it again under the same id (dnd5e refuses enchantment effects
 * added to an existing item, so they can only be born with it; a replacement by the official item goes the same way). What dnd5e
 * drops on the way is put back or refused before anything is written — rules in core/diagnostic/no-loss.mjs. When the new item is
 * not created (an error, or a `preCreateItem` hook of another module refusing it), the original is put back under its id.
 */
import { MODULE_ID } from "../../constants.mjs";
import { esc, loc, log, sleep } from "../shared.mjs";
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

/**
 * §885: puts these effects on an existing document exactly as their data says. dnd5e wakes an enchantment meant for the item itself
 * (`transfer`) as soon as it is created there, whatever its data (`EnchantmentData#_preCreate`), and copies its riders with it: a dormant
 * profile would be at work. Created without `transfer`, then given it: an update wakes nothing.
 * @param {Item|Actor} parent
 * @param {object[]} effects  Source data, ids included.
 * @param {object} [options]  Options of both writes.
 */
export async function createEffects(parent, effects, options={}) {
  const held = effects.filter(e => (e.type === "enchantment") && e.transfer);
  await parent.createEmbeddedDocuments("ActiveEffect", effects.map(e => held.includes(e) ? { ...e, transfer: false } : e), { ...options, keepId: true });
  const born = held.filter(e => parent.effects.has(e._id));
  if ( born.length ) await parent.updateEmbeddedDocuments("ActiveEffect", born.map(e => ({ _id: e._id, transfer: true })), options);
}

/** What rebuilding this item now would lose (`rebuildBlockers`): empty when nothing. */
export function rebuildBlockersOf(item) {
  const castSpells = item.system?.activities?.getByType?.("cast")?.filter(a => a.cachedSpell).length ?? 0;
  return rebuildBlockers({ concentration: concentratesOn(item), castSpells });
}

/**
 * The preview's warning for a replacement the GM asks for on an item that holds a concentration or casts spells, or that carries effects
 * of its own the official version does not have (`effects`, their names), or "".
 */
export function replacementCost(item, effects=[]) {
  const reasons = rebuildBlockersOf(item).map(b => loc(`Macro.RepairItems.Blocked.${b}`));
  if ( effects.length ) reasons.push(loc("Macro.RepairItems.OwnEffects", { names: esc(effects.join(", ")) }));
  if ( !reasons.length ) return "";
  return ` — ⚠ ${loc("Macro.RepairItems.ReplaceLoses", { reasons: reasons.join(", ") })}`;
}

/** Waits until dnd5e has cleared these favourites (`_clearFavorites`, not awaited by the deletion), at most `maxMs`. */
async function favoritesCleared(actor, itemId, maxMs=3000) {
  for ( let waited = 0; waited < maxMs; waited += 50 ) {
    if ( !favoritesOf(actor._source?.system?.favorites, itemId).length ) return;
    await sleep(50);
  }
}

/** Creates `data` under its id where the item was; the created item, or null (refused or failed: the error is logged). */
async function createAt(parent, data) {
  try {
    if ( !parent ) return (await Item.implementation.create(data, { keepId: true })) ?? null;
    return (await parent.createEmbeddedDocuments("Item", [data], { keepId: true }))?.[0] ?? null;
  } catch(err) {
    log(`diagnostic: creating item ${data.name} (${data._id}) failed`, err);
    return null;
  }
}

/**
 * Deletes the item, then creates `data` under the same id in the same place (sheet, token or world). Its favourites, which dnd5e
 * clears on deletion, are put back; a world item keeps its folder and ownership. When the creation fails, the original is put back
 * (favourites too) and the error says so; when even that fails, the error carries `lostItem` (the repair names its backup).
 * The caller checks `rebuildBlockersOf` first when nothing asked for the loss.
 * @param {Item} item
 * @param {object} data  Source data of the new item, `_id` equal to the item's.
 * @returns {Promise<Item>}
 */
export async function rebuildItem(item, data) {
  const parent = item.parent;
  const original = item.toObject();
  data.ownership = original.ownership;
  if ( !parent ) data.folder = original.folder ?? null;
  const favorites = parent ? favoritesOf(parent._source?.system?.favorites, item.id) : [];
  const putFavorites = async () => {
    const back = favorites.length ? withFavorites(parent._source?.system?.favorites, favorites) : null;
    if ( back ) await parent.update({ "system.favorites": back });
  };
  if ( parent ) await parent.deleteEmbeddedDocuments("Item", [item.id], replacing());
  else await item.delete(replacing());
  if ( favorites.length ) await favoritesCleared(parent, item.id);
  const created = await createAt(parent, data);
  if ( created ) { await putFavorites(); return created; }
  const restored = await createAt(parent, original);
  if ( restored ) {
    await putFavorites();
    throw new Error(loc("Diagnostic.RebuildPutBack", { name: original.name }));
  }
  throw Object.assign(new Error(loc("Diagnostic.RebuildLost", { name: original.name })), { lostItem: original.name });
}
