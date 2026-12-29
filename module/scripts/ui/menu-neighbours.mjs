/**
 * The entries neighbour modules add to the menu of a token, through the hook `tokenMenu` (a door's and a square's: menu-entries-place.mjs).
 * The engine names none of these modules; without a listener, the menu is its own.
 */

import { MODULE_ID } from "../constants.mjs";

/**
 * §39.4: the neighbouring modules add their entries to a token's menu (Darsh Loot: "Trade" on another PC) through the hook
 * `dnd5e-combat.tokenMenu` — `(entries, { token, target, aggressive })`, each entry `{ icon, label, run(event) }`
 * (`offensive: true`: an attack or other offensive action, shown in red for a user who chose it — MNU-20, #460)
 * (`group: "<key>"`: its category — entries of one group stay together, a line separates two groups; without it the entry stays
 * after what was pushed before it and draws no line, MNU-80 to MNU-82) pushed into `entries`. The engine knows none; with none registered, the menu is its own. The hook may fire several times for one
 * right click (the menu is built, then rebuilt with Shift, and `api.ui` reads its entries): a listener only adds entries, with no
 * other effect — the action goes in `run`.
 */
export function withNeighbourEntries(entries, token, target, aggressive) {
  // §39.4: on the client that builds another token's menu (right click, `api.ui.tokenMenu`):
  // `(entries, { token, target, aggressive })` — `token` is null for the GM with no token selected (#470), `aggressive` then false;
  // push `{ icon, label, run(event), group? }` into `entries`; nothing else (the hook fires
  // several times per right click).
  Hooks.callAll(`${MODULE_ID}.tokenMenu`, entries, { token, target, aggressive });
  return entries.filter(e => e && (typeof e.run === "function") && e.label);
}
