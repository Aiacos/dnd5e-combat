/**
 * The context menu of actors (issue #460, spec MNU): its settings and when a right-click on a token opens the engine's menu.
 * The rules are in core/table/actor-menu.mjs; this file reads the token and the user's setting.
 *
 * Setting: `actorMenuShiftOnly` (user: each person's own, found on any machine; off by default). On, a plain right-click on a
 * player character's or an NPC's token is left to Foundry (its Token HUD), and Shift + right-click opens the engine's menu.
 * Setting: `actorMenuOffensiveRed` (user, off by default). On, the offensive entries of a token's menu show in red (MNU-21).
 * Settings: `actorMenuHud` (user, off by default) and one box per Token HUD control (`HUD_CONTROLS`, ticked or not by default, MNU-30).
 */

import { MODULE_ID } from "../constants.mjs";
import { isObjectToken } from "../adapter/movement/bodies.mjs";
import { isActorMenuToken, opensMenu } from "../core/table/actor-menu.mjs";
import { offeredControls } from "../core/table/hud-controls.mjs";

export const SHIFT_ONLY_SETTING = "actorMenuShiftOnly";
export const OFFENSIVE_RED_SETTING = "actorMenuOffensiveRed";
export const HUD_SETTING = "actorMenuHud";

let registered = false;
const userFlag = key => registered && (game.settings.get(MODULE_ID, key) === true);
/** MNU-10: does this user open an actor's menu with Shift + right-click only? */
export const shiftOnly = () => userFlag(SHIFT_ONLY_SETTING);

/** MNU-21: does this user want the offensive entries of a token's menu in red? */
export const offensiveInRed = () => userFlag(OFFENSIVE_RED_SETTING);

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

/** MNU-10 to MNU-12: does this right-click on `token` open the engine's menu (and not Foundry's Token HUD)? */
export function rightClickOpensMenu(event, token) {
  return opensMenu(event, { actor: hasActorMenu(token), shiftOnly: shiftOnly() });
}

export function registerActorMenu() {
  const boxes = [[SHIFT_ONLY_SETTING, false], [OFFENSIVE_RED_SETTING, false], [HUD_SETTING, false],
    ...offeredControls().map(c => [c.setting, c.byDefault])];
  for ( const [key, byDefault] of boxes ) {
    game.settings.register(MODULE_ID, key, {
      name: `DND5ECOMBAT.Reglage.${key}.Nom`, hint: `DND5ECOMBAT.Reglage.${key}.Aide`,
      scope: "user", config: true, type: Boolean, default: byDefault
    });
  }
  registered = true;
}
