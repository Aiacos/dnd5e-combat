/**
 * The context menu of actors (issue #460, spec MNU): its settings and when a right-click on a token opens the engine's menu.
 * The rules are in core/table/actor-menu.mjs; this file reads the token and the user's setting.
 *
 * Setting: `actorMenuShiftOnly` (user: each person's own, found on any machine; off by default). On, a plain right-click on a
 * player character's or an NPC's token is left to Foundry (its Token HUD), and Shift + right-click opens the engine's menu.
 * Setting: `actorMenuOffensiveRed` (user, off by default). On, the offensive entries of a token's menu show in red (MNU-21).
 */

import { MODULE_ID } from "../constants.mjs";
import { isObjectToken } from "../adapter/movement/bodies.mjs";
import { isActorMenuToken, opensMenu } from "../core/table/actor-menu.mjs";

export const SHIFT_ONLY_SETTING = "actorMenuShiftOnly";
export const OFFENSIVE_RED_SETTING = "actorMenuOffensiveRed";

let registered = false;
const userFlag = key => registered && (game.settings.get(MODULE_ID, key) === true);
const shiftOnly = () => userFlag(SHIFT_ONLY_SETTING);

/** MNU-21: does this user want the offensive entries of a token's menu in red? */
export const offensiveInRed = () => userFlag(OFFENSIVE_RED_SETTING);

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
  for ( const key of [SHIFT_ONLY_SETTING, OFFENSIVE_RED_SETTING] ) {
    game.settings.register(MODULE_ID, key, {
      name: `DND5ECOMBAT.Reglage.${key}.Nom`, hint: `DND5ECOMBAT.Reglage.${key}.Aide`,
      scope: "user", config: true, type: Boolean, default: false
    });
  }
  registered = true;
}
