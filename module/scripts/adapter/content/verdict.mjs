/**
 * The verdict on an item: the layers read on the living item, handed to the pure verdict (core/content/verdict.mjs).
 * On demand only (a button, an inspection): nothing here is cached, and nothing in play calls it.
 */

import { verdictFrom } from "../../core/content/verdict.mjs";
import { layersOf, contentApplies, withoutDasOf } from "./content.mjs";
import { engineHandledOf } from "./automation.mjs";

/**
 * What the engine reads for an item, layer by layer: NPC feature text, enchantment, shipped content, each table another module
 * registered, world override, the item's own flags — what the engine handles for it in its own code — and, with no rule at all,
 * what its dnd5e data leaves to the general rules.
 * It says what is declared, never that it was played. `withoutDas`: the item is on the world's "without DAS" list — none of the
 * layers shown is read in play, the item is used by dnd5e alone.
 * @param {Item} item
 * @returns {ReturnType<typeof verdictFrom>|null}  null without an item.
 */
export function verdictOf(item) {
  if ( !item || (typeof item !== "object") ) return null;
  const { identifier, text, enchant, tables, world, item: own } = layersOf(item);
  return verdictFrom({
    identifier,
    layers: [{ layer: "text", entry: text }, { layer: "enchant", ...enchant },
      ...tables.map(t => ({ layer: t.source ? "registered" : "shipped", ...t })), { layer: "world", ...world }, { layer: "item", ...own }],
    activities: Array.from(item.system?.activities ?? [], a => a.type),
    effects: item.effects?.size ?? 0,
    applies: contentApplies(),
    withoutDas: withoutDasOf(identifier?.id ?? null),
    handled: engineHandledOf(item, identifier?.id ?? null)
  });
}
