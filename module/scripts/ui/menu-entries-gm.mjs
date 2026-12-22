/**
 * The context menu's entries on a creature that are the GM's tools (roll request, effect applier, Heroic Inspiration, catalyst, a wait
 * to force), and the bug report. Taken out of ui/pointer-menu.mjs.
 */

import { loc } from "../runtime/shared.mjs";
import { groupRollEntry } from "./group-roll.mjs";
import { debugMenuEntry } from "./debug-report.mjs";
import { effectApplierEntry } from "./effect-applier.mjs";
import { setHeroic } from "../runtime/rolls/heroic.mjs";
import { atCostMenuEntry } from "./success-at-cost.mjs";
import { armCatalyst, catalystArmed, catalystOf } from "../runtime/characters/catalyst.mjs";
import { forceWait, waitsOf } from "../runtime/table/player-waits.mjs";
import { MENU_GROUPS, tagEntries } from "../core/table/menu-groups.mjs";

/**
 * §242 : MJ, sur une créature — « Demander un jet » (la fenêtre de demande, ce token et la sélection cochés). Dans le menu du moteur seulement
 * (retour de l'utilisateur, 2026-10-25 : pas dans le HUD du token) ; sur son propre token aussi, où l'entrée « HUD » le garde à portée.
 */
export function pushGroupRoll(entries, target) {
  // Issue #32 : MJ — pendant la pause d'un jet raté de 1 ou 2 de ce token : offrir le succès à un prix.
  const atCost = atCostMenuEntry(target);
  if ( atCost ) entries.unshift({ ...atCost, group: MENU_GROUPS.URGENT });
  const entry = groupRollEntry(target);
  if ( entry ) entries.push(entry);
  // §628: GM — « Apply an effect… »: the effect applier on this token and the selection (removed by the setting `effectApplierMenu`).
  const applier = effectApplierEntry(target);
  if ( applier ) entries.push(applier);
  // §282 : MJ, sur un personnage joueur — donner ou retirer l'Inspiration héroïque.
  const heroic = heroicEntry(target);
  if ( heroic ) entries.push(heroic);
  // §289 : MJ — Seconde peau : le catalyseur du changement vécu.
  const change = game.user.isGM ? catalystOf(target?.actor) : null;
  if ( change && !catalystArmed(target.actor) ) {
    entries.push({ icon: "fa-solid fa-paw-claws", label: loc("Catalyseur.Menu", { item: change.item.name }), run: () => armCatalyst(target.actor) });
  }
  // §290 : MJ — fenêtres sans délai : forcer la réponse que le joueur de ce personnage tarde à donner.
  for ( const wait of game.user.isGM ? waitsOf(target?.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-forward", label: loc("Attente.Menu", { name: wait.userName, what: wait.label }), run: () => forceWait(wait.id) });
  }
  // §380 : « Rapport de bug… » — le MJ sur toute créature, un joueur sur les siennes (le contexte de ce token est joint).
  tagEntries(entries, MENU_GROUPS.GM);
  const bug = debugMenuEntry(target);
  if ( bug ) entries.push({ ...bug, group: MENU_GROUPS.REPORT });
}

function heroicEntry(target) {
  const actor = target?.actor;
  if ( !game.user.isGM || (actor?.type !== "character") ) return null;
  const on = !!actor.system.attributes?.inspiration;
  return { icon: on ? "fa-regular fa-star" : "fa-solid fa-star", label: loc(on ? "Heroique.MenuRetirer" : "Heroique.MenuDonner"),
    run: () => setHeroic(actor, !on) };
}
