/**
 * The text of a living item handed to the pure reader (core/text/spell-text.mjs), and its reading set beside the item's verdict
 * (core/content/reading.mjs). ON DEMAND ONLY — a button, an inspection: nothing here is cached, nothing in play calls it,
 * and `contentOf` never does. A reading proposes; it is never applied.
 */

import { readText } from "../../core/text/spell-text.mjs";
import { readingVerdict } from "../../core/content/reading.mjs";
import { normalizeText, fingerprint } from "../../core/text/normalize.mjs";
import { contentOf, englishCondition } from "./content.mjs";
import { verdictOf } from "./verdict.mjs";

/** An item's activities, effects and range as the plain data the reader takes. */
export function readerDataOf(item) {
  const activities = Array.from(item?.system?.activities ?? []).map(a => ({
    id: a.id, type: a.type, name: a.name ?? "",
    activation: { type: a.activation?.type ?? "", condition: englishCondition(item, a) },
    effects: (a.effects ?? []).map(e => e._id ?? e.id), onSave: a.damage?.onSave ?? null,
    template: !!(a._source ?? a).target?.template?.type
  }));
  const effects = (item?.effects?.contents ?? Array.from(item?.effects ?? [])).map(e => ({ id: e.id, statuses: [...(e.statuses ?? [])] }));
  // The item's range: a description has no header, and "teleport to a space within range" reads its distance from it (§621).
  const r = item?.system?.range;
  const range = (r?.units && (r.value !== null) && (r.value !== undefined) && (r.value !== "")) ? { value: r.value, units: r.units } : null;
  return { activities, effects, range };
}

/** The text the reader reads for an item: the untranslated description a translation module kept, else the description. */
function textOf(item) {
  const original = item?.flags?.babele?.originalPayload?.description;
  const kept = (typeof original === "string") && !!original;
  return { html: kept ? original : (item?.system?.description?.value ?? ""), source: kept ? "original" : "description" };
}

/**
 * The fingerprint of the text a reading of this item would be made from — to tell, without reading anything, that the text a
 * stored draft came from has changed since. "" for an item without text.
 * @param {Item} item
 * @returns {string}
 */
export function textFingerprintOf(item) {
  return fingerprint(normalizeText(textOf(item).html).text);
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
  const { html, source } = textOf(item);
  // The untranslated text a translation module kept is the source compendium's, in English: the caller's hint (the client's
  // language) does not apply to it — a short original (a link, roll enrichers only) would otherwise read as French and be left out.
  const reading = readText({ html, language: (source === "original") ? "en" : language, ...readerDataOf(item), entry: contentOf(item).entry });
  const verdict = verdictOf(item);
  return { reading, verdict, view: readingVerdict(verdict, reading), source };
}
