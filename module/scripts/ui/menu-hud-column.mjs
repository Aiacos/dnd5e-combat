/**
 * The column of Token HUD controls on the right of an actor's context menu (issue #460, spec MNU-30 to MNU-41).
 *
 * Shown when the user ticked « Token HUD controls on the right of the menu », on the menu of a player character's or an NPC's token
 * (MNU-01: not a corpse, an object, a group), the GM's own token included (MNU-31); to a GM only until the player step (MNU-32).
 * Each button calls what the Token HUD's button calls, on the menu's token only (runtime/table/hud-actions.mjs, MNU-33). Its labels
 * are the core's own (`HUD.*`), so they read as in the Token HUD in every language. A button stays in the menu after its click and
 * shows the new state (MNU-40); « Configure » closes the menu, as its window opens.
 */

import { hudControlsFor } from "../core/table/hud-controls.mjs";
import { openTokenConfig, sortFrontOrBack, toggleCombat, toggleLocked, toggleTarget, toggleVisibility } from "../runtime/table/hud-actions.mjs";
import { log } from "../runtime/shared.mjs";
import { chosenHudControls, hasActorMenu, hudColumnOn } from "./actor-menu.mjs";

/**
 * Per control: its icon, its label (a core `HUD.*` key, `on` when the state is active), its state, what it does, whether it closes
 * the menu. `state`: true / false for a toggle, null for a plain button.
 */
const CONTROLS = {
  sort: { icon: () => "fa-solid fa-bring-forward", label: () => "HUD.ToFrontOrBack", state: () => null, run: sortFrontOrBack },
  lock: { icon: doc => (doc.locked ? "fa-solid fa-lock" : "fa-solid fa-lock-open"), label: doc => (doc.locked ? "HUD.Unlock" : "HUD.Lock"),
    state: doc => !!doc.locked, run: toggleLocked },
  config: { icon: () => "fa-solid fa-gear", label: () => "HUD.OpenConfig", state: () => null, run: openTokenConfig, closes: true },
  visibility: { icon: doc => (doc.hidden ? "fa-solid fa-eye-slash" : "fa-solid fa-eye"), label: doc => (doc.hidden ? "HUD.Show" : "HUD.Hide"),
    state: doc => !!doc.hidden, run: toggleVisibility },
  target: { icon: () => "fa-solid fa-bullseye", label: doc => (doc.object?.isTargeted ? "HUD.Untarget" : "HUD.Target"),
    state: doc => !!doc.object?.isTargeted, run: toggleTarget },
  combat: { icon: () => "fa-solid fa-swords", label: doc => (doc.inCombat ? "HUD.ExitCombat" : "HUD.EnterCombat"),
    state: doc => !!doc.inCombat, run: toggleCombat }
};

/** Paints one button from the token's current state. */
function paint(button, control, doc) {
  const label = game.i18n.localize(control.label(doc));
  button.innerHTML = `<i class="${control.icon(doc)}" inert></i>`;
  button.setAttribute("aria-label", label);
  button.dataset.tooltip = label;
  const state = control.state(doc);
  if ( state === null ) button.removeAttribute("aria-pressed");
  else button.setAttribute("aria-pressed", String(state));
  button.classList.toggle("active", state === true);
}

/**
 * The column for the menu of `target`, or null when it has none (setting off, a player, not an actor's menu, nothing ticked).
 * @param {TokenDocument} target
 * @param {{ close: () => void }} options  `close`: closes the menu (a control that opens a window)
 * @returns {HTMLElement|null}
 */
export function buildHudColumn(target, { close }) {
  const doc = target?.document ?? target;
  if ( !game.user.isGM || !hudColumnOn() || !doc?.object || !hasActorMenu(doc) ) return null;
  const ids = hudControlsFor({ chosen: chosenHudControls(), isGM: game.user.isGM, canConfigure: game.user.can("TOKEN_CONFIGURE"),
    canCombat: ui.combat !== null }).filter(id => id in CONTROLS);
  if ( !ids.length ) return null;
  const column = document.createElement("div");
  column.classList.add("hud-column");
  column.setAttribute("role", "toolbar");
  column.setAttribute("aria-orientation", "vertical");
  for ( const id of ids ) {
    const control = CONTROLS[id];
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.control = id;
    paint(button, control, doc);
    button.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      if ( control.closes ) close();
      button.disabled = true;
      try { await control.run(doc); }
      catch(err) { log(`menu HUD ${id}`, err); }
      finally {
        button.disabled = false;
        if ( button.isConnected ) paint(button, control, doc);
      }
    });
    column.append(button);
  }
  return column;
}
