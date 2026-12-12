/**
 * The world's list of items that never go through DAS (core/content/vanilla-list.mjs), read from its world setting. `contentOf` asks for
 * it for every item (adapter/content/content.mjs): like the world override, the setting is read once and kept until it changes
 * (`forgetWithoutDasList`, at its `onChange`: runtime/table/vanilla.mjs).
 *
 * Imports nothing of the adapter: adapter/content/content.mjs reads it, and gives `withoutDasOf(item)`.
 */

import { MODULE_ID } from "../../constants.mjs";
import { normalizeList } from "../../core/content/vanilla-list.mjs";

export const WITHOUT_DAS_SETTING = "withoutDas";

let read = null;

/** The setting changed: the list is read again at the next call. */
export function forgetWithoutDasList() {
  read = null;
}

/** The listed identifiers, as a set. Do not change it: it is shared. */
export function withoutDasSet() {
  // `game.settings` is the same object for the whole session; another one (a simulated world) makes what was read stale.
  if ( read && (read.settings === game.settings) ) return read.ids;
  let stored = [];
  // Asked before the setting is registered (a content read during `init`): nothing is listed yet.
  try { stored = game.settings.get(MODULE_ID, WITHOUT_DAS_SETTING); }
  catch { return EMPTY; }
  read = { settings: game.settings, ids: new Set(normalizeList(stored)) };
  return read.ids;
}

const EMPTY = Object.freeze(new Set());

/** The listed identifiers, sorted. */
export const withoutDasList = () => [...withoutDasSet()].sort();

/** Whether an identifier is listed. */
export const isWithoutDasId = id => !!id && withoutDasSet().has(id);

/** Writes the list. GM only (a world setting). */
export async function writeWithoutDasList(list) {
  const ids = normalizeList(list);
  await game.settings.set(MODULE_ID, WITHOUT_DAS_SETTING, ids);
  forgetWithoutDasList();   // the setting's `onChange` does it too; here for who reads right after the write
  return ids;
}
