/**
 * MNU-03: the engine's own entries in the menu of an object it does not pilot (a trap, a group… `isUnpilotedObject`): Foundry's Token HUD
 * and the bug report. Every other entry of the engine is about a creature (observe, attack, aid, follow, a roll or an effect asked of it).
 * The neighbours' entries are added by the callers, as for a creature.
 */

import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { MENU_GROUPS } from "../core/table/menu-groups.mjs";
import { debugMenuEntry } from "./debug-report.mjs";
import { tokenHudEntries } from "./token-hud.mjs";

/**
 * @param {TokenDocument} token
 * @param {{ hud: boolean }} options  `hud`: may this user open its Token HUD from this menu?
 * @returns {object[]|null}  null: this token is no such object, its menu is a creature's
 */
export function objectEntries(token, { hud }) {
  if ( !isUnpilotedObject(token) ) return null;
  const bug = debugMenuEntry(token);
  return [...(hud ? tokenHudEntries(token) : []), ...(bug ? [{ ...bug, group: MENU_GROUPS.REPORT }] : [])];
}
