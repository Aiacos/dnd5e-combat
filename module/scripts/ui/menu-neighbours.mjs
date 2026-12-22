/**
 * The entries neighbour modules add to the menu of a token, through the hook `tokenMenu` (a door's and a square's: menu-entries-place.mjs).
 * The engine names none of these modules; without a listener, the menu is its own.
 */

import { MODULE_ID } from "../constants.mjs";

/**
 * §39.4 : les modules voisins ajoutent leurs entrées au menu d'un token (Darsh Loot : « Échanger » sur un autre PJ) par le
 * hook `dnd5e-combat.tokenMenu` — `(entries, { token, target, aggressive })`, chaque entrée `{ icon, label, run(event) }`
 * (`offensive: true` : an attack or other offensive action, shown in red for a user who chose it — MNU-20, #460)
 * (`group: "<key>"`: its category — entries of one group stay together, a line separates two groups; without it the entry stays
 * after what was pushed before it and draws no line, MNU-80 to MNU-82) poussée dans `entries`. Le moteur n'en connaît aucun ; sans inscrit, le menu est le sien. Le hook peut partir plusieurs fois
 * pour un même clic droit (le menu se construit, puis se reconstruit avec Maj, et `api.ui` lit ses entrées) : un écouteur ne fait
 * qu'ajouter des entrées, sans autre effet — l'action va dans `run`.
 */
export function withNeighbourEntries(entries, token, target, aggressive) {
  // §39.4 : sur le client qui construit le menu d'un autre token (clic droit, `api.ui.tokenMenu`) :
  // `(entries, { token, target, aggressive })` — `token` is null for the GM with no token selected (#470), `aggressive` then false ;
  // pousser `{ icon, label, run(event), group? }` dans `entries` ; rien d'autre (le hook part plusieurs fois par clic droit).
  Hooks.callAll(`${MODULE_ID}.tokenMenu`, entries, { token, target, aggressive });
  return entries.filter(e => e && (typeof e.run === "function") && e.label);
}
