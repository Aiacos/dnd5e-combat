/**
 * The context menu of actors (issue #460, spec MNU): its settings and when a right-click on a token opens the engine's menu.
 * The rules are in core/table/actor-menu.mjs; this file reads the token and the user's setting.
 *
 * Setting: `actorMenuGesture` (user: each person's own, found on any machine): the press that opens the menu of a player
 * character's or an NPC's token — right-click (default), Shift + right-click, middle click (MNU-10 to MNU-14), or right-click with
 * the middle click for Foundry's Token HUD (MNU-17). The former box
 * `actorMenuShiftOnly` stays registered, hidden, only to carry a ticked box over to Shift + right-click (MNU-15).
 * Setting: `actorMenuOffensiveRed` (user, off by default). On, the offensive entries of a token's menu show in red (MNU-21).
 * Setting: `menuPortraits` (user, on by default): with several elements under the pointer, one portrait each (ui/menu-stack.mjs, MNU-108).
 * Setting: `tokenHudMenu` (user, on by default): the menu's entry « Token HUD » (ui/token-hud.mjs, MNU-110).
 * Settings: `actorMenuHud` (user, off by default) and one box per Token HUD control (`HUD_CONTROLS`, ticked or not by default, MNU-30).
 */

import { MODULE_ID } from "../constants.mjs";
import { isObjectToken } from "../adapter/movement/bodies.mjs";
import { MENU_GESTURES, gestureFromFormerBox, gestureWarned, isActorMenuToken, leavesRightClick, menuGestureOf, opensMenu, opensTokenHud } from "../core/table/actor-menu.mjs";
import { offeredControls } from "../core/table/hud-controls.mjs";
import { route } from "../runtime/router.mjs";
import { esc, loc, log } from "../runtime/shared.mjs";

export const GESTURE_SETTING = "actorMenuGesture";
const FORMER_SHIFT_SETTING = "actorMenuShiftOnly";
export const OFFENSIVE_RED_SETTING = "actorMenuOffensiveRed";
export const HUD_SETTING = "actorMenuHud";
export const PORTRAITS_SETTING = "menuPortraits";
export const HUD_ENTRY_SETTING = "tokenHudMenu";

let registered = false;
const userFlag = key => registered && (game.settings.get(MODULE_ID, key) === true);
/** MNU-10: the press this user opens an actor's menu with: "right", "shift", "middle" or "hud" (right-click, MNU-17). */
export const menuGesture = () => (registered ? menuGestureOf(game.settings.get(MODULE_ID, GESTURE_SETTING)) : "right");

/** MNU-11, MNU-14: does a plain right-click on this user's actors go to Foundry (Shift + right-click or middle click chosen)? */
export const rightClickToFoundry = () => leavesRightClick(menuGesture());

/** MNU-17: does this press ask for Foundry's Token HUD? */
export const pressOpensHud = event => opensTokenHud(event, menuGesture());

/** MNU-21: does this user want the offensive entries of a token's menu in red? */
export const offensiveInRed = () => userFlag(OFFENSIVE_RED_SETTING);

/** MNU-108: does this user want a portrait for each of several elements under the pointer? */
export const menuPortraitsOn = () => userFlag(PORTRAITS_SETTING);

/** MNU-110: does this user want the entry « Token HUD » in the menu? */
export const hudEntryOn = () => !registered || userFlag(HUD_ENTRY_SETTING);

/** MNU-30: does this user want the Token HUD controls on the right of an actor's menu? */
export const hudColumnOn = () => userFlag(HUD_SETTING);

/** MNU-30: the user's choice per offered control: `{ [id]: boolean }`. */
export const chosenHudControls = () => Object.fromEntries(offeredControls().map(c => [c.id, userFlag(c.setting)]));

/** The token's document (a Token, a TokenDocument). */
const documentOf = token => token?.document ?? token;

/** MNU-01: is this token's menu an actor's menu (a living PC or NPC, not an object)? */
export function hasActorMenu(token) {
  const doc = documentOf(token);
  const actor = doc?.actor;
  const dead = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  return isActorMenuToken({ actorType: actor?.type, object: isObjectToken(doc), dead: actor?.statuses?.has(dead) === true });
}

/** MNU-10 to MNU-14: does this press (its button and modifier keys) on `token` open the engine's menu? */
export function pressOpensMenu(event, token) {
  return opensMenu(event, { actor: hasActorMenu(token), gesture: menuGesture() });
}

/**
 * MNU-16: what the settings window adds to the gesture's row for a pending or stored `value`: a red badge beside its name and a
 * warning under it, while Shift + right-click is chosen. Empty strings for any other row or value.
 */
export function gestureRowWarning(id, value) {
  if ( (id !== `${MODULE_ID}.${GESTURE_SETTING}`) || !gestureWarned(value) ) return { badge: "", warning: "" };
  return {
    badge: `<span class="das-settings__badge dnd5e-combat-not-recommended">${esc(loc("Reglage.actorMenuGesture.Deconseille"))}</span>`,
    warning: `<div class="das-warning dnd5e-combat-gesture-warning"><i class="fa-solid fa-triangle-exclamation"></i> `
      + `${esc(loc("Reglage.actorMenuGesture.Avertissement"))}</div>`
  };
}

/** MNU-15: a user who ticked the former box and never chose a gesture gets Shift + right-click; the former box is then cleared. */
export async function carryFormerBox() {
  const stored = game.settings.storage.get("world")?.getSetting?.(`${MODULE_ID}.${GESTURE_SETTING}`, game.userId);
  const gesture = gestureFromFormerBox({ formerOn: game.settings.get(MODULE_ID, FORMER_SHIFT_SETTING), chosen: !!stored });
  if ( !gesture ) return;
  await game.settings.set(MODULE_ID, GESTURE_SETTING, gesture);
  await game.settings.set(MODULE_ID, FORMER_SHIFT_SETTING, false);
  log(`actor menu: the former box "Menu only with Shift" became the gesture "${gesture}"`);
}

export function registerActorMenu() {
  game.settings.register(MODULE_ID, GESTURE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${GESTURE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${GESTURE_SETTING}.Aide`,
    scope: "user", config: true, type: String, default: MENU_GESTURES[0],
    choices: Object.fromEntries(MENU_GESTURES.map(g => [g, `DND5ECOMBAT.Reglage.${GESTURE_SETTING}.Choix.${g}`]))
  });
  game.settings.register(MODULE_ID, FORMER_SHIFT_SETTING, { scope: "user", config: false, type: Boolean, default: false });
  const boxes = [[PORTRAITS_SETTING, true], [HUD_ENTRY_SETTING, true], [OFFENSIVE_RED_SETTING, false], [HUD_SETTING, false],
    ...offeredControls().map(c => [c.setting, c.byDefault])];
  for ( const [key, byDefault] of boxes ) {
    game.settings.register(MODULE_ID, key, {
      name: `DND5ECOMBAT.Reglage.${key}.Nom`, hint: `DND5ECOMBAT.Reglage.${key}.Aide`,
      scope: "user", config: true, type: Boolean, default: byDefault
    });
  }
  registered = true;
  route("ready", carryFormerBox, { always: true, label: "actor menu: former Shift box not carried over" });
}
