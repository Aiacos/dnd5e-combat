/**
 * Settings the GM imposes on players, in the settings window (spec `SETTINGS.md` §4): the GM's « Players » tab (a value for the players
 * and an « Impose » switch per row) and the greyed row a player sees. The window owns the draft and the saving; this file draws and
 * reports a click. Rules: core/support/settings-imposed.mjs; the mechanism: runtime/support/settings-imposed.mjs.
 */
import { MODULE_ID } from "../constants.mjs";
import { loc, esc } from "../runtime/shared.mjs";
import { imposableIds } from "../runtime/support/settings-imposed.mjs";
import { splitId } from "../core/support/settings-imposed.mjs";

export const PLAYERS_TAB = "players";

/** The tab the window adds to the Core's module for a GM: it holds no setting row of its own. */
export function playersTab() {
  return { id: PLAYERS_TAB, icon: "fa-solid fa-users", label: "DND5ECOMBAT.Reglages.Onglet.players", keys: [], tools: [], custom: PLAYERS_TAB, count: imposableIds().filter(settingOf).length };
}

const settingOf = id => game.settings.settings.get(id);

/** The imposable settings that are registered, in order, grouped by module: `[[namespace, [id, ...]], ...]` (the Core first). */
const byModule = () => {
  const groups = new Map();
  for ( const id of imposableIds().filter(settingOf) ) {
    const [ns] = splitId(id);
    groups.set(ns, [...(groups.get(ns) ?? []), id]);
  }
  return [...groups];
};

/** The control of one row: a checkbox for a boolean, a select for a setting with choices. Disabled while the switch is off. */
function valueControl(id, value, off) {
  const s = settingOf(id);
  const disabled = off ? "disabled" : "";
  const key = esc(id);
  if ( s.choices ) {
    const options = Object.entries(s.choices).map(([v, label]) =>
      `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(game.i18n.localize(label))}</option>`).join("");
    return `<select data-imposed-value="${key}" ${disabled}>${options}</select>`;
  }
  return `<input type="checkbox" data-imposed-value="${key}" ${value ? "checked" : ""} ${disabled}>`;
}

/**
 * The tab's markup. `draft`: « module.key » → the value for the players of every row whose switch is on (the window's pending copy
 * of the world setting); `own(id)`: the GM's own value of a setting, shown on a row whose switch is off; `title(ns)`: a module's name.
 */
export function playersPanel({ draft, own, title }) {
  const rowsOf = ids => ids.map(id => {
    const on = Object.hasOwn(draft, id);
    const s = settingOf(id);
    const warn = id === `${MODULE_ID}.clickToMove` ? `<p class="hint">${esc(loc("Reglages.Imposes.AvertirClic"))}</p>` : "";
    return `<div class="das-settings__row client${on ? "" : " off"}" data-imposed-row="${esc(id)}">
      <div><div class="name">${esc(game.i18n.localize(s.name))}</div>${warn}</div>
      <div class="ctl">${valueControl(id, on ? draft[id] : own(id), !on)}
        <slide-toggle data-imposed-on="${esc(id)}" ${on ? "checked" : ""} aria-label="${esc(loc("Reglages.Imposes.Imposer"))}"></slide-toggle>
        <span class="das-settings__frame-tag">${esc(loc("Reglages.Imposes.Imposer"))}</span></div></div>`;
  }).join("");
  const rows = byModule().map(([ns, ids]) => `<h3 class="das-settings__group">${esc(title(ns))}</h3>${rowsOf(ids)}`).join("");
  return `<section class="das-settings__frame das-imposed"><h4 class="das-settings__frame-head"><i class="fa-solid fa-users"></i><span>${esc(loc("Reglages.Imposes.Titre"))}</span></h4>
    <p class="das-settings__group-intro">${esc(loc("Reglages.Imposes.Intro"))}</p>${rows}</section>`;
}

/** Binds the tab's switches and values: `edit(id, { on })` or `edit(id, { value })`, then the window redraws; `open()`: the GM's tag. */
export function bindPlayers(element, edit, open) {
  for ( const tag of element.querySelectorAll("[data-imposed-open]") ) tag.addEventListener("click", () => open());
  for ( const box of element.querySelectorAll("[data-imposed-on]") ) {
    box.addEventListener("change", () => edit(box.dataset.imposedOn, { on: box.checked }));
  }
  for ( const input of element.querySelectorAll("[data-imposed-value]") ) {
    input.addEventListener("change", () => edit(input.dataset.imposedValue, { value: (input.type === "checkbox") ? input.checked : input.value }));
  }
}

/** A player's row of a setting the GM fixed: the tag « Set by the GM » (no padlock: the window draws none on this row). */
export function imposedTag() {
  const tip = esc(loc("Reglages.Imposes.EtiquetteAide"));
  return `<span class="das-settings__badge imposed" data-tooltip="${tip}"><i class="fa-solid fa-user-shield"></i> ${esc(loc("Reglages.Imposes.Etiquette"))}</span>`;
}


/** The GM's own row of a setting he imposes on the players: the tag « Imposed on players »; a click opens the « Players » tab. */
export function imposedOnPlayersTag() {
  const tip = esc(loc("Reglages.Imposes.PourJoueursAide"));
  return `<button type="button" class="das-settings__badge imposed" data-imposed-open data-tooltip="${tip}"><i class="fa-solid fa-users"></i> ${esc(loc("Reglages.Imposes.PourJoueurs"))}</button>`;
}
