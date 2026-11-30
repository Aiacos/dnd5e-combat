/**
 * The verdict on an item: the layers read on the living item, handed to the pure verdict (core/content/verdict.mjs).
 * On demand only (a button, an inspection): nothing here is cached, and nothing in play calls it.
 */

import { verdictFrom } from "../core/content/verdict.mjs";
import { declarationsOf } from "../content/index.mjs";
import { layersOf, contentApplies } from "./content.mjs";

/**
 * What the engine reads for an item, layer by layer: NPC feature text, enchantment, shipped content, each table another module
 * registered, world override, the item's own flags — and, with no rule at all, what its dnd5e data leaves to the general rules.
 * It says what is declared, never that it was played.
 * @param {Item} item
 * @returns {ReturnType<typeof verdictFrom>|null}  null without an item.
 */
export function verdictOf(item) {
  if ( !item || (typeof item !== "object") ) return null;
  const { identifier, text, enchant, world, item: own } = layersOf(item);
  const tables = declarationsOf(identifier.id).map(({ source, entry }) => ({ layer: source ? "registered" : "shipped", source, entry }));
  return verdictFrom({
    identifier,
    layers: [{ layer: "text", entry: text }, { layer: "enchant", entry: enchant }, ...tables, { layer: "world", entry: world }, { layer: "item", entry: own }],
    activities: Array.from(item.system?.activities ?? [], a => a.type),
    effects: item.effects?.size ?? 0,
    applies: contentApplies()
  });
}
