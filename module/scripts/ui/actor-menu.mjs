/**
 * The context menu of actors (issue #460, spec MNU): its settings and when a right-click on a token opens the engine's menu.
 * The rules are in core/table/actor-menu.mjs; this file reads the token and the user's setting.
 *
 * Setting: `actorMenuShiftOnly` (user: each person's own, found on any machine; off by default). On, a plain right-click on a
 * player character's or an NPC's token is left to Foundry (its Token HUD), and Shift + right-click opens the engine's menu.
 */

import { MODULE_ID } from "../constants.mjs";
import { isObjectToken } from "../adapter/movement/bodies.mjs";
import { isActorMenuToken, opensMenu } from "../core/table/actor-menu.mjs";

export const SHIFT_ONLY_SETTING = "actorMenuShiftOnly";

let shiftOnlyRegistered = false;
const shiftOnly = () => shiftOnlyRegistered && (game.settings.get(MODULE_ID, SHIFT_ONLY_SETTING) === true);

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
  game.settings.register(MODULE_ID, SHIFT_ONLY_SETTING, {
    name: `DND5ECOMBAT.Reglage.${SHIFT_ONLY_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${SHIFT_ONLY_SETTING}.Aide`,
    scope: "user", config: true, type: Boolean, default: false
  });
  shiftOnlyRegistered = true;
}
