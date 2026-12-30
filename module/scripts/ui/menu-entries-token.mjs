/**
 * The context menu's entries on another creature's token: attacks, aid, follow, endings… and those of the GM with no token selected.
 * Taken out of ui/pointer-menu.mjs.
 */

import { isAttackableObject, isObjectToken } from "../adapter/movement/bodies.mjs";
import { areAdjacent } from "../adapter/effects/conditions.mjs";
import { readUnitFactors } from "../adapter/movement/units.mjs";
import { isKnockedOut } from "../adapter/health/knockout.mjs";
import { firstAid } from "../runtime/health/knockout.mjs";
import { administerPotion } from "../runtime/items/potion-choice.mjs";
import { healingPotionActivity } from "../adapter/items/potions.mjs";
import { grappleShoveOf, unarmedAttackOf, helpActivityOf } from "../adapter/turn/basics.mjs";
import { pilotOf } from "../adapter/summons/pilot.mjs";
import { hostileTo } from "../runtime/engine/actions.mjs";
import { leaderOf, canFollow, follow, unfollow } from "../runtime/movement/follow.mjs";
import { holdsOf, releaseGrapple } from "../runtime/attack/grapple.mjs";
import { endingsOn, endFor } from "../runtime/effects/action-end.mjs";
import { loc } from "../runtime/shared.mjs";
import { effectOfProfile } from "../adapter/engine/usage.mjs";
import { engageWith, inCombat, observe } from "./pointer.mjs";
import { MENU_GROUPS, tagEntries } from "../core/table/menu-groups.mjs";
import { openMenu } from "./pointer-menu.mjs";
import { familiarEntries, mountEntries } from "./menu-entries-self.mjs";
import { pushGroupRoll } from "./menu-entries-gm.mjs";
import { objectEntries } from "./menu-entries-object.mjs";
import { attackEntries, commandEntries, strikeEntries, unarmedEntry } from "./menu-entries-attack.mjs";
import { withNeighbourEntries } from "./menu-neighbours.mjs";
import { tokenHudEntries } from "./token-hud.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";

/**
 * §41.3: follow this creature, or — if it is one's own (familiar, summon, other character) — tell it to follow.
 * Nothing on a hostile creature.
 */
function followEntries(token, target) {
  const entries = [];
  // §255: one does not follow an object (placed trap, spiritual weapon), and it follows no one.
  if ( hostileTo(token, target) || isObjectToken(target) || isObjectToken(token) ) return entries;
  if ( leaderOf(token) === target ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.NePlusSuivre", { name: shownName(target) }), run: () => unfollow(token) });
  else if ( canFollow(token, target) ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.Suivre", { name: shownName(target) }), run: () => follow(token, target) });
  if ( target.isOwner ) {
    if ( leaderOf(target) === token ) entries.push({ icon: "fa-solid fa-hand", label: loc("Menu.ResteIci", { name: shownName(target) }), run: () => unfollow(target) });
    else if ( canFollow(target, token) ) entries.push({ icon: "fa-solid fa-paw", label: loc("Menu.SuisMoi", { name: shownName(target) }), run: () => follow(target, token) });
  }
  return entries;
}

/**
 * §43.2: end, by one's action, an effect that another creature bears (content `actionEnds`, `by: "other"`) —
 * shake a sleeper (Sleep, Hypnotic Pattern), free by a check (Ensnaring Strike). The token comes into contact first.
 */
function endingEntries(token, target) {
  return endingsOn(target).map(ending => ({
    icon: (ending.rule.verb === "wake") ? "fa-solid fa-bell" : "fa-solid fa-hand-holding-hand",
    label: (ending.rule.verb === "wake") ? loc("Menu.Reveiller", { name: shownName(target) }) : loc("Menu.Liberer", { name: shownName(target), item: ending.item.name }),
    run: () => endFor(token, target, ending)
  }));
}

/**
 * Issue #31: "Give a drink" of each healing potion on its sheet to a non-hostile creature in contact (2024 rule: drinking or
 * giving a potion to drink, Bonus Action), GM and players. One entry per potion (same name: only one).
 */
function potionEntries(token, target) {
  if ( !token.isOwner || !target.actor || (target === token) || hostileTo(token, target) ) return [];
  if ( !areAdjacent(token, target, readUnitFactors()) ) return [];
  const seen = new Set();
  const entries = [];
  for ( const item of token.actor?.items ?? [] ) {
    const activity = healingPotionActivity(item);
    if ( !activity || seen.has(item.name) ) continue;
    seen.add(item.name);
    entries.push({ icon: "fa-solid fa-flask", label: loc("Menu.FaireBoire", { item: item.name, name: shownName(target) }),
      run: event => administerPotion(target, activity, { event }) });
  }
  return entries;
}

/**
 * #470 (MNU-67): the menu of a token for the GM with no token selected — Observe, Token HUD, the GM's entries that need no acting
 * creature, and the neighbours' (hook `tokenMenu` with `token: null`, `aggressive: false`). « Token HUD » selects the token first
 * (ui/token-hud.mjs). An object the engine does not pilot: what is no creature's (MNU-03).
 */
export function handlessTokenEntries(target) {
  const object = objectEntries(target, { hud: true });
  if ( object ) return withNeighbourEntries(object, null, target, false);
  const entries = [
    { icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW },
    ...tokenHudEntries(target)
  ];
  pushGroupRoll(entries, target);
  return withNeighbourEntries(entries, null, target, false);
}

export function tokenEntries(token, target, { aggressive=true }={}) {
  const object = objectEntries(target, { hud: game.user.isGM });   // MNU-03
  if ( object ) return [...((aggressive && isAttackableObject(target)) ? attackEntries(token, target) : []), ...object];   // MNU-162
  const entries = [];
  // §16.15: a controlled object offers the activities of its commands (Spiritual Weapon's attack, the Hand's effects).
  const pilot = pilotOf(token);
  entries.push(...commandEntries(token, target, pilot, { aggressive }));
  tagEntries(entries, MENU_GROUPS.ATTACK);
  if ( pilot ) {   // neither weapon, nor bare hands, nor Grapple: an object only has its commands
    entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW });
    return entries;
  }
  // §210: first aid to a creature knocked out in contact (Medicine DC 10), friend or enemy.
  if ( isKnockedOut(target.actor) && areAdjacent(token, target, readUnitFactors()) ) {
    entries.push({ icon: "fa-solid fa-kit-medical", label: loc("Menu.PremiersSoins", { name: shownName(target) }), run: () => firstAid(token, target) });
  }
  entries.push(...potionEntries(token, target));   // issue #31: giving a healing potion to drink
  tagEntries(entries, MENU_GROUPS.AID);
  // §16.44: on a neutral or friendly creature, nothing offensive (Shift, menu open, to show it).
  if ( !aggressive ) {
    // Releasing is not offensive: it stays at hand, even on a friendly creature.
    if ( holdsOf(token, target).length ) entries.push({ icon: "fa-solid fa-hand-holding", label: loc("Menu.Relacher"), run: () => releaseGrapple(token, target) });
    entries.push(...endingEntries(token, target));
    entries.push(...followEntries(token, target));
    entries.push(...familiarEntries(token, target));
    entries.push(...mountEntries(token, target));
    tagEntries(entries, MENU_GROUPS.ACTION);
    entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW });
    if ( game.user.isGM ) entries.push(...tokenHudEntries(target));
    pushGroupRoll(entries, target);
    return entries;
  }
  entries.push(...strikeEntries(token, target));
  // §15.2: the unarmed strike and its Grapple / Shove (ours, or a class's), on another creature.
  // §16.44: a single button, which opens the choice (unarmed strike, Grapple, Shove: prone, Shove: pushed back).
  const unarmed = unarmedAttackOf(token.actor);
  const grapple = grappleShoveOf(token.actor);
  const bare = [];
  if ( unarmed ) bare.push(unarmedEntry(token, target, unarmed));
  // §18.23: a creature one already grapples is not grappled again — the Grapple gives way to "Release".
  const holding = holdsOf(token, target).length > 0;
  if ( holding ) bare.push({ icon: "fa-solid fa-hand-holding", label: loc("Menu.Relacher"), run: () => releaseGrapple(token, target) });
  for ( const profile of grapple?.effects ?? [] ) {
    const effect = effectOfProfile(profile, grapple.item);
    const name = effect?.name;
    if ( !name ) continue;
    if ( holding && effect.statuses?.has("grappled") ) continue;
    bare.push({ icon: "fa-solid fa-hands", label: name, run: event => engageWith(token, target, grapple, { event, choice: profile._id }), offensive: true });
  }
  if ( bare.length === 1 ) entries.push(bare[0]);
  else if ( bare.length ) entries.push({ icon: "fa-solid fa-hand-fist", label: loc("Menu.MainsNuesChoix"), run: event => openMenu(event, bare) });
  // §18.22: Help (attack part), in combat, on an enemy — move up to it if it is reachable this turn.
  const help = helpActivityOf(token.actor);
  // §411: on a creature that is not an enemy (Shift), Help stays offered, greyed out — the click says why and can force.
  if ( help && inCombat() ) {
    entries.push({ icon: "fa-solid fa-handshake-angle", label: loc("Menu.Soutien"), run: event => engageWith(token, target, help, { event }),
      preview: { token, target, activity: help } });
  }
  tagEntries(entries, MENU_GROUPS.ATTACK);
  entries.push(...endingEntries(token, target));
  entries.push(...followEntries(token, target));
  entries.push(...familiarEntries(token, target));
  entries.push(...mountEntries(token, target));
  tagEntries(entries, MENU_GROUPS.ACTION);
  entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW });
  if ( game.user.isGM ) entries.push(...tokenHudEntries(target));
  pushGroupRoll(entries, target);
  return entries;
}
