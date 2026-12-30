/**
 * The context menu's entries on one's own token, and those a familiar or a mount adds to any token. Taken out of ui/pointer-menu.mjs.
 */

import { MODULE_ID } from "../constants.mjs";
import { isNonLethal, setNonLethal } from "../adapter/health/knockout.mjs";
import { pilotOf, commandActivities, commandLabel, transposeOf } from "../adapter/summons/pilot.mjs";
import { transpose } from "../runtime/engine/actions.mjs";
import { leaderOf, unfollow } from "../runtime/movement/follow.mjs";
import { canDismiss, dismissPilot, useCommand } from "../runtime/summons/pilot.mjs";
import { canPocket, canRecall, pocketedFamiliar, dismissFamiliar } from "../runtime/summons/familiar.mjs";
import { revertActivityOf } from "../adapter/characters/wildshape.mjs";
import { formRevertOf } from "../adapter/monsters/coven.mjs";
import { revertShape } from "../runtime/monsters/coven.mjs";
import { leaveForm } from "../runtime/characters/wildshape.mjs";
import { canStandUp, standUp } from "../runtime/movement/prone.mjs";
import { upkeepsOf, canMaintain, maintain } from "../runtime/spells/control.mjs";
import { escapableRestraintsOf } from "../adapter/effects/escape.mjs";
import { escapeGrapple } from "../runtime/attack/grapple.mjs";
import { ownEndingsOf } from "../runtime/effects/action-end.mjs";
import { swallowerOf } from "../adapter/monsters/swallow.mjs";
import { loc, notice } from "../runtime/shared.mjs";
import { wallsOfCaster } from "../adapter/areas/wall-side.mjs";
import { flipWallSide } from "../runtime/areas/wall-side.mjs";
import { engageWith } from "./pointer.mjs";
import { startRecall } from "./pointer-mouse.mjs";
import { commandActivitiesFor, mountEntry } from "../runtime/summons/mount.mjs";
import { endMark, marksOf } from "../runtime/effects/use-mark.mjs";
import { MENU_GROUPS, tagEntries } from "../core/table/menu-groups.mjs";
import { pickUpEntries } from "../runtime/items/scatter.mjs";
import { igniteEntries } from "../runtime/areas/flammable.mjs";
import { burningEntries } from "../runtime/effects/burning.mjs";
import { climbEntries } from "../runtime/movement/climb.mjs";
import { flightEntries } from "../runtime/movement/altitude.mjs";
import { standingMasteryEntries } from "./standing-mastery.mjs";
import { pushGroupRoll } from "./menu-entries-gm.mjs";
import { objectEntries } from "./menu-entries-object.mjs";
import { withNeighbourEntries } from "./menu-neighbours.mjs";
import { tokenHudEntries } from "./token-hud.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";

/**
 * §210: the non-lethal blows switch in its token's context menu — hidden by default (user's decision,
 * 2026-10-21); it stays on the fist button of the Combat UI bar. World setting.
 */
export const NONLETHAL_MENU_SETTING = "nonLethalMenu";
const nonLethalOffered = () => { try { return game.settings.get(MODULE_ID, NONLETHAL_MENU_SETTING) === true; } catch { return false; } };

/**
 * On one's own token: Escape, if grappled (any creature, NPCs included); Dismiss, if it is a controlled object
 * that ends the spell (§16.15: a player has no right to delete a token, not even their own).
 */
const grappledSelf = token => (token?.actor?.statuses?.has("grappled") === true) || !!swallowerOf(token)?.rule.escape   // §18.21
  || (escapableRestraintsOf(token?.actor).length > 0)   // §16.54: restrained, with a check to break free
  || (ownEndingsOf(token?.actor).length > 0);   // §43.2: an effect that its action ends (Otto's Irresistible Dance)
/** §43.2: the label of "Escape" when there is neither grapple nor restraint — "End: Gaseous Form". */
function escapeLabel(token) {
  const actor = token?.actor;
  if ( actor?.statuses?.has("grappled") || swallowerOf(token)?.rule.escape || escapableRestraintsOf(actor).length ) return loc("Menu.Echapper");
  const endings = ownEndingsOf(actor);
  return (endings.length === 1) ? loc("Menu.MettreFin", { item: endings[0].item.name }) : loc("Menu.Echapper");
}
/** §102: the menu of one's own token opens as soon as it has an entry — from the engine or a neighbouring module. */
export const hasSelfMenu = token => selfEntries(token).length > 0;
export function selfEntries(token) {
  const object = objectEntries(token, { hud: token.isOwner });   // MNU-03
  if ( object ) return withNeighbourEntries(object, token, token, false);
  const entries = [];
  if ( canStandUp(token) ) entries.push({ icon: "fa-solid fa-person-arrow-up-from-line", label: loc("Menu.SeRelever"), run: () => standUp(token) });
  // §285: sustain a spell with the Magic action (Crown of Madness).
  for ( const { effect, item } of token.isOwner ? upkeepsOf(token.actor) : [] ) {
    if ( canMaintain(token, effect) ) entries.push({ icon: "fa-solid fa-crown", label: loc("Controle.Maintenir", { item: item.name }), run: () => maintain(token, effect, item) });
  }
  if ( grappledSelf(token) ) entries.push({ icon: "fa-solid fa-person-running", label: escapeLabel(token), run: event => escapeGrapple(token, { event }) });
  // #409: end a mark the engine put on use (Celestial Revelation's transformation) — the GM or the token's owner.
  for ( const mark of token.isOwner ? marksOf(token.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-circle-stop", label: loc("Menu.MettreFin", { item: mark.name }), run: () => endMark(token.actor, mark) });
  }
  // §16.39: leaving Wild Shape (Bonus Action).
  const revert = revertActivityOf(token.actor);
  if ( revert ) entries.push({ icon: "fa-solid fa-paw", label: loc("Forme.Reprendre"), run: event => leaveForm(revert, event) });
  // §498: a form taken for a time (`changesForm.revertAfter`) — reverting by hand, before the end of the duration or when it
  // is not automatic (`auto: false`).
  else if ( token.isOwner && formRevertOf(token) ) entries.push({ icon: "fa-solid fa-rotate-left", label: loc("Forme.Reprendre"), run: () => revertShape(token) });
  // §16.15: the commands that only target the object (Interposing Hand).
  const pilot = pilotOf(token);
  for ( const activity of pilot ? commandActivities(pilot, { self: true }) : [] ) {
    entries.push({ icon: "fa-solid fa-hand", label: loc("Menu.Utiliser", { name: commandLabel(activity) }), run: event => useCommand(token, activity, event) });
  }
  // §169: flip the burning side of a Wall of Fire it has placed.
  if ( token.isOwner ) for ( const wall of wallsOfCaster(token) ) {
    const item = fromUuidSync(wall.getFlag("dnd5e", "item") ?? "", { strict: false });
    entries.push({ icon: "fa-solid fa-fire", label: loc("MurFace.Retourner", { item: item?.name ?? wall.name }), run: () => flipWallSide(wall) });
  }
  // §187: pick up caltrops, ball bearings scattered on its cell or in contact (out of combat).
  entries.push(...pickUpEntries(token));
  // §188: light an oil puddle, a web, in contact, with a flame.
  entries.push(...burningEntries(token));   // §212: put out one's flames
  entries.push(...igniteEntries(token));
  // §192: climbing the wall one touches; while climbing, letting oneself fall.
  entries.push(...climbEntries(token));
  // §238: taking off or landing, according to the speeds of its sheet.
  entries.push(...flightEntries(token));
  // §537: the standing mastery of each weapon that offers a choice (Tactical Master).
  entries.push(...standingMasteryEntries(token));
  // §210: non-lethal blows (like BG3's switch) — turn on or off, if the world setting shows it in this menu.
  if ( token.isOwner && token.actor && nonLethalOffered() ) {
    const on = isNonLethal(token.actor);
    entries.push({ icon: on ? "fa-solid fa-hand-fist" : "fa-regular fa-hand-fist", label: loc(on ? "Menu.NonLetalCouper" : "Menu.NonLetalActiver"),
      run: () => setNonLethal(token.actor, !on).then(v => notice(token, loc(v ? "Assomme.Actif" : "Assomme.Inactif"))) });
  }
  // §38.2: "Trickster's Transposition" — from the illusion or from its caster.
  const swap = transposeOf(token);
  if ( swap ) entries.push({ icon: "fa-solid fa-arrows-rotate", label: loc("Menu.Echanger", { name: shownName(swap.illusion === token ? swap.caster : swap.illusion) }), run: () => transpose(token) });
  if ( canDismiss(token) ) entries.push({ icon: "fa-solid fa-xmark", label: loc("Menu.Renvoyer", { name: shownName(token) }), run: () => dismissPilot(token) });
  // §107: the familiar goes into its pocket dimension (from its token); its master recalls it from there (from theirs).
  entries.push(...familiarEntries(token, token));
  // §490 (B08): getting off one's mount.
  entries.push(...mountEntries(token, token));
  // §41.3: this token follows someone.
  const leader = leaderOf(token);
  if ( leader ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.NePlusSuivre", { name: shownName(leader) }), run: () => unfollow(token) });
  tagEntries(entries, MENU_GROUPS.ACTION);
  pushGroupRoll(entries, token);   // §242: GM
  // §102: neighbouring modules also add their entries on one's own token (hook `tokenMenu`, `target === token`).
  const all = withNeighbourEntries(entries, token, token, false);
  // The menu replaces the core's HUD on right click: its owner (not only the GM) finds it again through this entry.
  // First of all: the last category puts it before the bug report (MNU-84).
  if ( all.length && token.isOwner ) all.unshift(...tokenHudEntries(token));
  return all;
}

/**
 * §107: on a familiar, "Dismiss to its pocket dimension" (for whoever owns its master); on the token of a master
 * whose pocket keeps a familiar, "Recall X" (their own token only: the cell is chosen around them).
 */
export function familiarEntries(token, target) {
  const entries = [];
  if ( canPocket(target) ) {
    entries.push({ icon: "fa-solid fa-box-archive", label: loc("Familier.Renvoyer", { name: shownName(target) }), run: () => dismissFamiliar(target) });
  }
  if ( (token === target) && canRecall(token) ) {
    entries.push({ icon: "fa-solid fa-dove", label: loc("Familier.Rappeler", { name: pocketedFamiliar(token).name }), run: () => startRecall(token) });
  }
  return entries;
}

/**
 * §490 (B08): mount this creature (or dismount), and the order to a companion — its master's gesture, `commands`.
 */
export function mountEntries(token, target) {
  const entries = [];
  const mount = mountEntry(token, target);
  if ( mount ) entries.push(mount);
  if ( token !== target ) {
    for ( const activity of commandActivitiesFor(token, target) ) {
      entries.push({ icon: "fa-solid fa-bullhorn", label: loc("Monture.Commander", { name: shownName(target), item: activity.item.name }),
        run: event => engageWith(token, target, activity, { event }) });
    }
  }
  return entries;
}
