/**
 * #424 A1: whether a setting has a stored value, and removing it. Foundry V14 (14.371) has no function for either:
 * - client scope: the key in the browser's storage (`client/helpers/client-settings.mjs:42-43`, the test of `#setClient` `:318`);
 * - world and user scopes: a `Setting` document of the world (`client-settings.mjs:46`, `getSetting(key, user)`
 *   `client/documents/collections/world-settings.mjs:35-37`), deleted under the rights of `common/documents/setting.mjs:33-36, 96-115`
 *   (world: `SETTINGS_MODIFY`; user: its owner or a GM).
 * Reading falls back to the declared default once nothing is stored (`client-settings.mjs:212-231`). A deletion runs no `onChange`
 * (`client/documents/setting.mjs` calls it only in `_onCreate` / `_onUpdate`, `:39-51`): this file runs it, on every client for a
 * document (hook `deleteSetting`), on this one for a client key, with the value read afterwards.
 */
import { logQuiet } from "../../quiet.mjs";

const LANG = "DND5ECOMBAT";
const configOf = id => game.settings.settings.get(id);
const ownerOf = s => ((s.scope === "user") ? game.userId : null);

/** The world's `Setting` document holding a world or user setting's value for this user, if any. */
function documentOf(s) {
  return game.settings.storage.get("world").getSetting(s.id, ownerOf(s)) ?? null;
}

/** Whether a value is stored for this setting (« module.key »), for this user and this browser. */
export function isStored(id) {
  const s = configOf(id);
  if ( !s ) return false;
  if ( s.scope === "client" ) return s.id in game.settings.storage.get("client");
  return !!documentOf(s);
}

/** Runs a setting's `onChange` with the value read now (its default once nothing is stored). */
export function runOnChange(id, options={}, userId=game.userId) {
  const s = configOf(id);
  if ( typeof s?.onChange !== "function" ) return;
  try { s.onChange(game.settings.get(s.namespace, s.key), options, userId); }
  catch(err) { logQuiet(err); /* a neighbour's onChange: the value is removed all the same */ }
}

/**
 * Removes the stored value of a setting (« module.key »). A user without the right gets a warning and nothing is sent.
 * @returns {Promise<{removed: boolean, reload: boolean}>}  `reload` when the setting asks for one (`requiresReload`).
 */
export async function removeStored(id) {
  const s = configOf(id);
  if ( !s ) return { removed: false, reload: false };
  if ( s.scope === "client" ) {
    const storage = game.settings.storage.get("client");
    if ( !(s.id in storage) ) return { removed: false, reload: false };
    storage.removeItem(s.id);
    runOnChange(s.id);
    Hooks.callAll("clientSettingChanged", s.id, game.settings.get(s.namespace, s.key), {});
    return { removed: true, reload: !!s.requiresReload };
  }
  const doc = documentOf(s);
  if ( !doc ) return { removed: false, reload: false };
  if ( !doc.canUserModify(game.user, "delete") ) {
    ui.notifications.warn(game.i18n.format(`${LANG}.Reglages.EffacerRefuse`, { name: game.i18n.localize(s.name ?? s.id) }));
    return { removed: false, reload: false };
  }
  await doc.delete();   // `onChange` runs on every client through the `deleteSetting` hook (onSettingDeleted)
  return { removed: true, reload: !!s.requiresReload };
}

/** Hook `deleteSetting`, on every client: the deleted value's setting runs its `onChange` with the value read now. */
export function onSettingDeleted(doc, options, userId) {
  if ( doc?.key ) runOnChange(doc.key, options, userId);
}
