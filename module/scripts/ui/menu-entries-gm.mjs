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
 * §242: GM, on a creature — "Request a roll" (the request window, this token and the selection ticked). In the engine's menu only
 * (user feedback, 2026-10-25: not in the token HUD); on one's own token too, where the "HUD" entry keeps it within reach.
 */
export function pushGroupRoll(entries, target) {
  // Issue #32: GM — during the pause of a roll that this token failed by 1 or 2: offer success at a price.
  const atCost = atCostMenuEntry(target);
  if ( atCost ) entries.unshift({ ...atCost, group: MENU_GROUPS.URGENT });
  const entry = groupRollEntry(target);
  if ( entry ) entries.push(entry);
  // §628: GM — « Apply an effect… »: the effect applier on this token and the selection (removed by the setting `effectApplierMenu`).
  const applier = effectApplierEntry(target);
  if ( applier ) entries.push(applier);
  // §282: GM, on a player character — give or remove Heroic Inspiration.
  const heroic = heroicEntry(target);
  if ( heroic ) entries.push(heroic);
  // §289: GM — "Second Skin": the trigger of the lived change.
  const change = game.user.isGM ? catalystOf(target?.actor) : null;
  if ( change && !catalystArmed(target.actor) ) {
    entries.push({ icon: "fa-solid fa-paw-claws", label: loc("Catalyseur.Menu", { item: change.item.name }), run: () => armCatalyst(target.actor) });
  }
  // §290: GM — windows without delay: force the answer that this character's player is slow to give.
  for ( const wait of game.user.isGM ? waitsOf(target?.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-forward", label: loc("Attente.Menu", { name: wait.userName, what: wait.label }), run: () => forceWait(wait.id) });
  }
  // §380: "Bug report…" — the GM on any creature, a player on their own (this token's context is attached).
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
