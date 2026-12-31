/**
 * The "lost-templates" check of the world diagnostic: items whose timed effect template was lost to V14's expiry (rules and the
 * story of the defect: core/diagnostic/lost-templates.mjs; the prevention: runtime/effects/template-expiry.mjs).
 *
 * Where the original of an item is looked for, in this order (real data: the item's own link resolves for most items; an item with no
 * link of its own sits in a creature that still links to its compendium entry):
 *  1. the item's own `_stats.compendiumSource` (`Compendium.<module>.<pack>.Item.<id>`, or a path into a pack creature
 *     `Compendium.<module>.<pack>.Actor.<id>.Item.<id>`);
 *  2. only when that link is empty or no longer resolves: the creature's own `_stats.compendiumSource` (an unlinked token: its base
 *     actor's), then the item of that creature with the same `_id`, else the only one with the same identifier.
 * An item whose own link resolves is never looked up elsewhere: that entry is the answer, whether it has the effect or not.
 */
import { esc, loc, logQuiet } from "../shared.mjs";
import { rootOf } from "./backup.mjs";
import { fresh } from "./fresh.mjs";
import { createEffects } from "./rebuild.mjs";
import { appliedEffectIds, expiredTemplates, goneTemplates, itemInCreature, missingEffectIds, unreachableReason }
  from "../../core/diagnostic/lost-templates.mjs";

const t = (key, data) => loc(`Diagnostic.LostTemplates.${key}`, data);

/** A compendium document by UUID, or null (an unknown module or entry makes `fromUuid` return null or throw). */
async function entryAt(uuid, cache) {
  if ( !uuid || !String(uuid).startsWith("Compendium.") ) return null;
  if ( !cache.has(uuid) ) cache.set(uuid, await fromUuid(uuid).catch(logQuiet) ?? null);
  return cache.get(uuid);
}

/** The creature an item sits in, as a document with a compendium link: an unlinked token's base actor, else the actor. */
const creatureOf = item => item.parent?.token?.baseActor ?? item.parent ?? null;

/**
 * The original of this item as data, or the reason there is none.
 * @returns {Promise<{ original: object }|{ reason: string, pack: string|null }>}
 */
async function originalOf(item, cache) {
  // The same sources the engine reads when it applies a breath whose effect is missing (adapter/engine/apply-effects.mjs).
  const links = doc => [doc?._stats?.compendiumSource, doc?.flags?.core?.sourceId].filter(u => typeof u === "string" && u.startsWith("Compendium."));
  const own = links(item);
  for ( const uuid of own ) {
    const entry = await entryAt(uuid, cache);
    if ( entry?.documentName === "Item" ) return { original: entry.toObject() };
  }
  const creatureLinks = links(creatureOf(item));
  for ( const uuid of creatureLinks ) {
    const creature = await entryAt(uuid, cache);
    const found = (creature?.documentName === "Actor") ? itemInCreature(item.toObject(), creature.items.map(i => i.toObject())) : null;
    if ( found ) return { original: found };
  }
  return unreachableReason({ sources: [...own, ...creatureLinks], hasPack: id => game.packs.has(id) });
}

/**
 * The tasks of the check, over these items (the caller lists them: world items, sheets, and the own items of unlinked tokens).
 * @param {Item[]} items
 * @param {(item: Item) => string} whereOf  The "creature — item" label.
 */
export async function lostTemplateTasks(items, whereOf) {
  const tasks = [];
  const cache = new Map();
  for ( const scanned of items ) {
    const data = scanned.toObject();
    if ( !appliedEffectIds(data).size ) continue;
    const root = rootOf(scanned);
    if ( !root ) continue;
    const where = whereOf(scanned);

    // Case 1: the template is still there, saved as expired.
    const expired = expiredTemplates(data);
    if ( expired.length ) {
      const names = esc(expired.map(e => e.name).join(", "));
      tasks.push({ root, where, text: t("Expired", { names }), preselect: true,
        apply: async () => {
          const item = fresh(scanned);
          const ids = expiredTemplates(item.toObject()).map(e => e.id);
          if ( !ids.length ) return t("NothingLeft", { names });
          await item.updateEmbeddedDocuments("ActiveEffect", ids.map(id => ({ _id: id, "duration.expired": false, start: null })));
          // `start: null` is what keeps V14 from tracking the template again (`isExpiryTrackable`), with or without DAS.
          const now = fresh(scanned);
          const still = ids.filter(id => (now.effects.get(id)?._source.duration.expired !== false) || (now.effects.get(id)?._source.start !== null));
          if ( still.length ) throw new Error(t("Refused", { names: esc(still.map(id => now.effects.get(id)?.name ?? id).join(", ")) }));
          return t("Reset", { names });
        } });
    }

    // Case 2: an activity names an effect the item no longer has.
    if ( !missingEffectIds(data).length ) continue;
    const found = await originalOf(scanned, cache);
    if ( !found.original ) {
      tasks.push({ root, where, preselect: false, text: t(`Unreachable.${found.reason}`, { count: missingEffectIds(data).length, pack: esc(found.pack ?? "") }) });
      continue;
    }
    const copies = goneTemplates(data, found.original);
    if ( !copies.length ) continue;
    const names = esc(copies.map(e => e.name).join(", "));
    // Not preselected: a GM who deleted the effect from the item sheet leaves the same trace (see the check's help).
    tasks.push({ root, where, text: t("Gone", { names }), preselect: false,
      apply: async () => {
        const item = fresh(scanned);
        const now = goneTemplates(item.toObject(), found.original);
        if ( !now.length ) return t("NothingLeft", { names });
        await createEffects(item, now);
        const refused = now.filter(e => !fresh(scanned).effects.has(e._id)).map(e => e.name);
        if ( refused.length ) throw new Error(t("Refused", { names: esc(refused.join(", ")) }));
        return t("PutBack", { names });
      } });
  }
  return tasks;
}
