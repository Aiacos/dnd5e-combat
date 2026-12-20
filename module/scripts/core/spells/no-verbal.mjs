/**
 * Heroes of Faerun F8 C, Boon of Revelry: `effectNoVerbal: { item, effect }` (an item identifier and the id of one of its effects). Pure.
 */
import { isDocId } from "../content/shared.mjs";

/** Error messages for the rule. */
export function validateEffectNoVerbal(entry, at="") {
  if ( !("effectNoVerbal" in entry) ) return [];
  const r = entry.effectNoVerbal;
  const ok = !!r && (typeof r === "object") && Object.keys(r).every(k => ["item", "effect"].includes(k))
    && (typeof r.item === "string") && !!r.item && isDocId(r.effect);
  return ok ? [] : [`${at}effectNoVerbal: { item: <identifier>, effect: <effect id> }`];
}
