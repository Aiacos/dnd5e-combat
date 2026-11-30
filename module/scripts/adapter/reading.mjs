/**
 * The text of a living item handed to the pure reader (core/spell-text.mjs), and its reading set beside the item's verdict
 * (core/content/reading.mjs). ON DEMAND ONLY — a button, an inspection: nothing here is cached, nothing in play calls it,
 * and `contentOf` never does. A reading proposes; it is never applied.
 */

import { readText } from "../core/spell-text.mjs";
import { readingVerdict } from "../core/content/reading.mjs";
import { contentOf } from "./content.mjs";
import { verdictOf } from "./verdict.mjs";

/** An item's activities and effects as the plain data the reader takes. */
export function readerDataOf(item) {
  const activities = Array.from(item?.system?.activities ?? []).map(a => ({
    id: a.id, type: a.type, name: a.name ?? "",
    activation: { type: a.activation?.type ?? "", condition: a.activation?.condition ?? "" },
    effects: (a.effects ?? []).map(e => e._id ?? e.id), onSave: a.damage?.onSave ?? null,
    template: !!(a._source ?? a).target?.template?.type
  }));
  const effects = (item?.effects?.contents ?? Array.from(item?.effects ?? [])).map(e => ({ id: e.id, statuses: [...(e.statuses ?? [])] }));
  return { activities, effects };
}

/**
 * What an item's text asks for, read now: the description (the original English a translation module kept, when there is one),
 * the mechanics understood in it, and for each whether the item's data or a rule the engine already reads covers it.
 * @param {Item} item
 * @param {{language?: string|null}} [options]   a language hint for a text too short to tell
 * @returns {{
 *   reading: ReturnType<typeof readText>, verdict: ReturnType<typeof verdictOf>, view: ReturnType<typeof readingVerdict>,
 *   source: "original"|"description"
 * }|null}  `source`: which text was read — `original`: the untranslated text kept in the item's flags. null without an item.
 */
export function readingOf(item, { language=null }={}) {
  if ( !item || (typeof item !== "object") ) return null;
  const original = item.flags?.babele?.originalPayload?.description;
  const html = (typeof original === "string" && original) ? original : (item.system?.description?.value ?? "");
  const reading = readText({ html, language, ...readerDataOf(item), entry: contentOf(item).entry });
  const verdict = verdictOf(item);
  return { reading, verdict, view: readingVerdict(verdict, reading), source: (html === original) ? "original" : "description" };
}
