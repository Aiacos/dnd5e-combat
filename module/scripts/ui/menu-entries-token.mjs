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
 * §41.3 : suivre cette créature, ou — si elle est à soi (familier, invocation, autre personnage) — lui dire de suivre.
 * Rien sur une créature hostile.
 */
function followEntries(token, target) {
  const entries = [];
  // §255 : on ne suit pas un objet (piège posé, arme spirituelle), et il ne suit personne.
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
 * §43.2 : mettre fin, par son action, à un effet que porte une autre créature (contenu `actionEnds`, `by: "other"`) —
 * secouer un dormeur (Sommeil, Motif hypnotique), libérer par un test (Frappe piégeuse). Le token vient au contact d'abord.
 */
function endingEntries(token, target) {
  return endingsOn(target).map(ending => ({
    icon: (ending.rule.verb === "wake") ? "fa-solid fa-bell" : "fa-solid fa-hand-holding-hand",
    label: (ending.rule.verb === "wake") ? loc("Menu.Reveiller", { name: shownName(target) }) : loc("Menu.Liberer", { name: shownName(target), item: ending.item.name }),
    run: () => endFor(token, target, ending)
  }));
}

/**
 * Issue #31 : « Faire boire » chaque potion de soins de sa fiche à une créature non hostile au contact (règle 2024 : boire ou faire
 * boire une potion, action Bonus), MJ et joueurs. Une entrée par potion (même nom : une seule).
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
  // §16.15 : un objet piloté propose les activités de ses commandes (attaque de l'Arme spirituelle, effets de la Main).
  const pilot = pilotOf(token);
  entries.push(...commandEntries(token, target, pilot, { aggressive }));
  tagEntries(entries, MENU_GROUPS.ATTACK);
  if ( pilot ) {   // ni arme, ni mains nues, ni Lutte : un objet n'a que ses commandes
    entries.push({ icon: "fa-solid fa-eye", label: loc("Menu.Observer"), run: () => observe(target), group: MENU_GROUPS.VIEW });
    return entries;
  }
  // §210 : premiers soins à une créature assommée au contact (Médecine DD 10), amie ou ennemie.
  if ( isKnockedOut(target.actor) && areAdjacent(token, target, readUnitFactors()) ) {
    entries.push({ icon: "fa-solid fa-kit-medical", label: loc("Menu.PremiersSoins", { name: shownName(target) }), run: () => firstAid(token, target) });
  }
  entries.push(...potionEntries(token, target));   // issue #31 : faire boire une potion de soins
  tagEntries(entries, MENU_GROUPS.AID);
  // §16.44 : sur une créature neutre ou amicale, rien d'offensif (Maj, menu ouvert, pour le montrer).
  if ( !aggressive ) {
    // Relâcher n'a rien d'offensif : il reste sous la main, même sur une créature amicale.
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
  // §15.2 : l'attaque à mains nues et sa Lutte / Bousculade (la nôtre, ou celle d'une classe), sur une autre créature.
  // §16.44 : un seul bouton, qui ouvre le choix (attaque à mains nues, Lutte, Bousculade : à terre, Bousculade : repoussé).
  const unarmed = unarmedAttackOf(token.actor);
  const grapple = grappleShoveOf(token.actor);
  const bare = [];
  if ( unarmed ) bare.push(unarmedEntry(token, target, unarmed));
  // §18.23 : une créature qu'on agrippe déjà ne se ré-agrippe pas — la Lutte laisse place à « Relâcher ».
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
  // §18.22 : Soutien (partie attaque), en combat, sur un ennemi — s'avancer jusqu'à lui s'il est atteignable ce tour-ci.
  const help = helpActivityOf(token.actor);
  // §411 : sur une créature qui n'est pas un ennemi (Maj), Soutien reste offert, grisé — le clic dit pourquoi et peut forcer.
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
