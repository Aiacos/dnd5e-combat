/**
 * The « Create on canvas » button (spec MNU-90 to MNU-95): an on/off button of the GM's token tools, beside « Theatre of the mind ».
 * Off (the default), the menu of a square leaves out the entries of the reserved group `create` (core/table/menu-groups.mjs).
 *
 *  - `createOnCanvas`: the state, each GM's own (`scope: "user"`), switched by the button;
 *  - `createOnCanvasButton`: a world setting, the button shown or not; hidden, the feature is off and the state is kept.
 *  - Neighbours follow it through the hook `dnd5e-combat.createOnCanvas` (`active`) and `api.createOnCanvas.active()`.
 */

import { MODULE_ID } from "../../constants.mjs";
import { createOffered } from "../../core/table/menu-groups.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";

export const CREATE_SETTING = "createOnCanvas";
export const CREATE_BUTTON_SETTING = "createOnCanvasButton";
/**
 * On the client of the GM whose « Create on canvas » changes (their button, or the button hidden or shown again): `(active)`, a
 * boolean. Never on a player's client. Read-only.
 */
export const CREATE_HOOK = `${MODULE_ID}.createOnCanvas`;

const read = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };   // not registered yet

/** Is « Create on canvas » on for this user? Always false for a player, and while the button is hidden. */
export function createOnCanvasActive() {
  return createOffered({ isGM: game.user?.isGM === true, shown: read(CREATE_BUTTON_SETTING, true), on: read(CREATE_SETTING, false) });
}

/** Switches this GM's « Create on canvas ». Returns false, with nothing written, for a player or while the button is hidden. */
export async function setCreateOnCanvas(on) {
  if ( !game.user.isGM || !read(CREATE_BUTTON_SETTING, true) ) return false;
  await game.settings.set(MODULE_ID, CREATE_SETTING, !!on);
  return true;
}

export const createOnCanvasApi = Object.freeze({ active: createOnCanvasActive, set: setCreateOnCanvas });

/** What this client last knew: the core calls `onChange` for another GM's own setting too, which changes nothing here. */
let known = false;
function changed() {
  const active = createOnCanvasActive();
  if ( game.user.isGM ) ui.controls?.render?.({ reset: true });   // the button may appear or go without a change of state
  if ( active === known ) return;
  known = active;
  log(`create on canvas ${active ? "on" : "off"}`);
  Hooks.callAll(CREATE_HOOK, active);
  ui.notifications?.info(loc(active ? "CreerScene.Actif" : "CreerScene.Inactif"));
}

export function registerCreateOnCanvas() {
  game.settings.register(MODULE_ID, CREATE_SETTING, { scope: "user", config: false, type: Boolean, default: false, onChange: changed });
  game.settings.register(MODULE_ID, CREATE_BUTTON_SETTING, {
    name: `DND5ECOMBAT.Reglage.${CREATE_BUTTON_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${CREATE_BUTTON_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true, onChange: changed
  });
  route("ready", () => { known = createOnCanvasActive(); }, { always: true, label: "create on canvas: state not read" });
  route("getSceneControlButtons", controls => {
    const tokens = controls.tokens;
    if ( !tokens?.tools || !game.user.isGM || !read(CREATE_BUTTON_SETTING, true) ) return;
    const last = Math.max(0, ...Object.values(tokens.tools).map(t => t.order ?? 0));
    tokens.tools["das-create"] = {
      name: "das-create", order: last + 1, icon: "fa-solid fa-square-plus", title: "DND5ECOMBAT.CreerScene.Bouton",
      toggle: true, active: createOnCanvasActive(), visible: true,
      onChange: (event, active) => { setCreateOnCanvas(active).catch(err => log("create on canvas not switched", err)); }
    };
  }, { always: true, label: "create on canvas: tool" });
}
