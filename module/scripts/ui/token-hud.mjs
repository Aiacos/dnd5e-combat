/**
 * Foundry's Token HUD, opened by the engine (spec MNU-67, MNU-71). Its Hide, Lock, front / back and level buttons act on the selected
 * tokens (core placeable-hud.mjs, token-hud.mjs), not on the token it is drawn on: that token is selected first, as the core's own
 * right-click does.
 */

import { loc } from "../runtime/shared.mjs";
import { MENU_GROUPS } from "../core/table/menu-groups.mjs";
import { hudEntryOn } from "./actor-menu.mjs";

/** The menu entry « Token HUD » of a token, in the last category, before the bug report (MNU-84): pushed before it. None when this user hid it (MNU-110). */
export const tokenHudEntries = document => (!hudEntryOn() ? [] : [{ icon: "fa-solid fa-gear", label: loc("Menu.Hud"), run: () => openTokenHud(document), group: MENU_GROUPS.REPORT }]);

/**
 * MNU-17: may this press open Foundry's Token HUD on the token of `document`? The core's own rule for its right-click (a GM or the
 * token's owner; not while a region is placed, a token dragged or a distance measured), and not while tokens are placed: the core's rule
 * leaves that out, and the click then belongs to the placement (it skips it).
 */
export const mayOpenHud = (document, event) => !canvas.tokens?._placementContext && (document?.object?._canHUD(game.user, event) === true);

/** MNU-17: opens Foundry's Token HUD on that token, or closes it when it is already open there. */
export function toggleTokenHud(document) {
  return document?.object?.hasActiveHUD ? canvas.hud.token.close() : openTokenHud(document);
}

/**
 * Opens Foundry's Token HUD on the token of `document`. Not selected, it becomes the only one; already selected, the selection stays,
 * so that a button acts on all of it. The viewed level stays: switching it redraws the canvas under the HUD.
 */
export function openTokenHud(document) {
  const token = document?.object;
  if ( !token ) return;
  if ( !token.controlled ) token.control({ releaseOthers: true, switchView: false });
  return canvas.hud.token.bind(token);
}
