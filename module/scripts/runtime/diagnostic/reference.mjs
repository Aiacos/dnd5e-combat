/**
 * §885: the official original of an item, for the world diagnostic, and whether an effect newly at work on it is one that original gives.
 *
 * An item's original is the compendium entry its own link names (`_stats.compendiumSource`), in the system's or an official module's
 * compendiums. An item with the same identifier is not its original: the 2014 Dragon Scale Mail, a homebrew ring and the five Rings of
 * Elemental Command share identifiers with Dungeon Master's Guide items that do something else. Only the same identifier AND the same
 * text make up for a missing link.
 */
import { logQuiet } from "../shared.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { withDataFixes } from "../../core/content/data-fixes.mjs";
import { sourceKind } from "../../core/diagnostic/item-sources.mjs";
import { givenBy, givesSensitive, sameText } from "../../core/diagnostic/effect-roles.mjs";

const IDENTIFIER_PACKS = ["dnd-dungeon-masters-guide.equipment", "dnd-players-handbook.equipment"];

const linksOf = item => [item._stats?.compendiumSource, item.flags?.dnd5e?.sourceId, item.flags?.core?.sourceId]
  .filter(uuid => (typeof uuid === "string") && ["reference", "premium"].includes(sourceKind(uuid)));

const originalName = doc => doc.flags?.babele?.originalName ?? null;

/** The item's text is still this original's: as shown now (translated or not), or untranslated. */
const hasTextOf = (item, doc) => sameText(item._source.system?.description?.value,
  [doc._source.system?.description?.value, doc.system?.description?.value, doc.flags?.babele?.originalPayload?.description]);

/** @returns {{ own: (item: Item) => Promise<{doc: Item, text: boolean}|null>, namesakes: (item: Item, options?: { all?: boolean }) => Promise<Item[]> }} */
export function referenceReader() {
  let index = null;
  const byIdentifier = async identifier => {
    if ( !index ) {
      index = new Map();
      for ( const id of IDENTIFIER_PACKS ) {
        const pack = game.packs.get(id);
        if ( !pack ) continue;
        for ( const e of await pack.getIndex({ fields: ["system.identifier"] }) ) {
          const key = e.system?.identifier;
          if ( key ) index.set(key, [...(index.get(key) ?? []), { pack, id: e._id, type: e.type }]);
        }
      }
    }
    return index.get(identifier) ?? [];
  };
  return {
    /** The original its link names. `text`: the item still has that original's text. */
    async own(item) {
      for ( const uuid of linksOf(item) ) {
        const doc = await fromUuid(uuid).catch(logQuiet);
        if ( doc?.documentName === "Item" ) return { doc, text: hasTextOf(item, doc) };
      }
      // No link (an old import), or one to a world or third-party compendium: the same identifier and the same text.
      const docs = await this.namesakes(item);
      const twin = docs.find(doc => hasTextOf(item, doc));
      return twin ? { doc: twin, text: true } : null;
    },
    /** The official items of the same type and identifier: those with the item's name when there are some, all of them otherwise (or with `all`). */
    async namesakes(item, { all=false }={}) {
      const identifier = item.system?.identifier;
      const hits = identifier ? (await byIdentifier(identifier)).filter(h => h.type === item.type) : [];
      const docs = (await Promise.all(hits.map(h => h.pack.getDocument(h.id)))).filter(Boolean);
      const named = docs.filter(d => [d.name, originalName(d)].includes(item._source.name));
      return (named.length && !all) ? named : docs;
    }
  };
}

/** An enchantment that a feature of this sheet puts on this item (ModifyItem advancement). */
function fromAdvancement(item, effect) {
  const [featureId, advancementId] = String(effect.flags?.dnd5e?.advancementOrigin ?? "").split(".");
  const advancement = item.parent?.items?.get(featureId)?._source.system?.advancement?.[advancementId];
  return advancement?.type === "ModifyItem";
}

/**
 * May this effect be newly at work on this item? Yes when the item's original gives it by itself, when a correction the Core declares for
 * this item adds it, or when it comes from a feature of the sheet or with an enchantment that may be there. A resistance, an immunity, a
 * vulnerability, a language or a light also asks that the item's text be the original's: what a rewritten text gives is unknown.
 * @param {Item} item
 * @param {string} effectId
 * @param {object|null} before  The item's source data before the repair.
 * @returns {Promise<boolean>}
 */
export async function vouched(item, effectId, before) {
  const effect = item.effects.get(effectId)?.toObject();
  if ( !effect ) return false;
  if ( fromAdvancement(item, effect) ) return true;
  const parent = String(effect.flags?.dnd5e?.dependentOn ?? "").split(".").at(-1);
  if ( parent && (parent !== effectId) && item.effects.has(parent) ) {
    return (before?.effects ?? []).some(e => e._id === parent) || vouched(item, parent, before);
  }
  const fixes = contentOf(item).entry?.dataFixes;
  if ( before && fixes && givenBy(effect, withDataFixes(before, fixes).data) ) return true;
  const original = await referenceReader().own(item);
  if ( !original || (givesSensitive(effect) && !original.text) ) return false;
  const data = original.doc.toObject();
  return givenBy(effect, data) || (!!fixes && givenBy(effect, withDataFixes(data, fixes).data));
}
