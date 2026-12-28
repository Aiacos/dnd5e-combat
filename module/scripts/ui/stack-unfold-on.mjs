/**
 * Setting `stackUnfold` (on by default) — the dynamic stack's setting, alone in its file: what stands down while it is on
 * (the aim's Tab over a pile, ui/aim-stack.mjs; the menu's portraits, ui/menu-stack.mjs) asks here, without loading the pile itself.
 *
 * Setting: `stackUnfold` (user, on by default). The pile: ui/stack-unfold.mjs.
 */

import { MODULE_ID } from "../constants.mjs";

export const UNFOLD_SETTING = "stackUnfold";

let registered = false;

/** Is the dynamic stack on for this user? */
export const unfoldOn = () => registered && (game.settings.get(MODULE_ID, UNFOLD_SETTING) === true);

export function registerUnfoldSetting() {
  game.settings.register(MODULE_ID, UNFOLD_SETTING, {
    name: `DND5ECOMBAT.Reglage.${UNFOLD_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${UNFOLD_SETTING}.Aide`,
    scope: "user", config: true, type: Boolean, default: true   // the main behaviour (the owner, 2026-12-26); off: the aim's Tab and the menu's portraits
  });
  registered = true;
}
