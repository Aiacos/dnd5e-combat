/**
 * #424 A2: the padlock of a DAS settings row whose default depends on the automation level (state: core/support/settings-lock.mjs).
 * A real button, `aria-pressed` when closed, a one-sentence tooltip naming the level that gives the default. The window binds it.
 */
import { MODULE_ID } from "../constants.mjs";
import { ATTACK_CLIENT_KEYS } from "../core/engine/auto-roll.mjs";
import { loc, esc } from "../runtime/shared.mjs";
import { automationLevel } from "../runtime/engine/levels.mjs";

/** The padlock's markup for a row (`state`: "open" | "closed" | null for no padlock). */
export function lockButton(id, state) {
  if ( !state ) return "";
  const level = game.i18n.localize(`DND5ECOMBAT.Accueil.Niveau.${automationLevel()}.Nom`);
  const closed = state === "closed";
  // #455: the two attack rows follow the automatic roll table (runtime/engine/auto-roll.mjs), not the level's own table.
  const table = ATTACK_CLIENT_KEYS.some(key => id === `${MODULE_ID}.${key}`) ? "Table" : "";
  const tip = loc(`Reglages.Cadenas.${closed ? "Ferme" : "Ouvert"}${table}`, { level });
  return `<button type="button" class="${MODULE_ID}-lock das-settings__lock ${state}" data-lock="${esc(id)}" aria-pressed="${closed}"
    aria-label="${esc(tip)}" data-tooltip="${esc(tip)}"><i class="fa-solid ${closed ? "fa-lock" : "fa-lock-open"}"></i>
    <span>${esc(loc(closed ? "Reglages.Cadenas.Garde" : "Reglages.Cadenas.Suit"))}</span></button>`;
}

/** Binds every padlock of the window's element (`this.element`) to `toggle(id)` (which redraws); the same padlock gets the focus back. */
export function bindLocks(element, toggle) {
  for ( const button of element.querySelectorAll("[data-lock]") ) {
    button.addEventListener("click", async () => {
      const id = button.dataset.lock;
      await toggle(id);
      element.querySelector(`[data-lock="${CSS.escape(id)}"]`)?.focus();
    });
  }
}
