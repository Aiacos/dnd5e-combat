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
 * §210 : l'interrupteur des coups non létaux dans le menu contextuel de son token — masqué par défaut (décision de l'utilisateur,
 * 2026-10-21) ; il reste au bouton poing de la barre de Combat UI. Réglage de monde.
 */
export const NONLETHAL_MENU_SETTING = "nonLethalMenu";
const nonLethalOffered = () => { try { return game.settings.get(MODULE_ID, NONLETHAL_MENU_SETTING) === true; } catch { return false; } };

/**
 * Sur son propre token : S'échapper, s'il est agrippé (toute créature, PNJ compris) ; Renvoyer, si c'est un objet piloté
 * qui met fin au sort (§16.15 : un joueur n'a pas le droit de supprimer un token, même le sien).
 */
const grappledSelf = token => (token?.actor?.statuses?.has("grappled") === true) || !!swallowerOf(token)?.rule.escape   // §18.21
  || (escapableRestraintsOf(token?.actor).length > 0)   // §16.54 : entravé, avec un test pour se libérer
  || (ownEndingsOf(token?.actor).length > 0);   // §43.2 : un effet auquel son action met fin (Danse irrésistible d'Otto)
/** §43.2 : le libellé de « S'échapper » quand il n'y a ni empoignade ni entrave — « Mettre fin : Forme gazeuse ». */
function escapeLabel(token) {
  const actor = token?.actor;
  if ( actor?.statuses?.has("grappled") || swallowerOf(token)?.rule.escape || escapableRestraintsOf(actor).length ) return loc("Menu.Echapper");
  const endings = ownEndingsOf(actor);
  return (endings.length === 1) ? loc("Menu.MettreFin", { item: endings[0].item.name }) : loc("Menu.Echapper");
}
/** §102 : le menu de son propre token s'ouvre dès qu'il a une entrée — du moteur ou d'un module voisin. */
export const hasSelfMenu = token => selfEntries(token).length > 0;
export function selfEntries(token) {
  const object = objectEntries(token, { hud: token.isOwner });   // MNU-03
  if ( object ) return withNeighbourEntries(object, token, token, false);
  const entries = [];
  if ( canStandUp(token) ) entries.push({ icon: "fa-solid fa-person-arrow-up-from-line", label: loc("Menu.SeRelever"), run: () => standUp(token) });
  // §285 : entretenir un sort par l'action Magie (Couronne du dément).
  for ( const { effect, item } of token.isOwner ? upkeepsOf(token.actor) : [] ) {
    if ( canMaintain(token, effect) ) entries.push({ icon: "fa-solid fa-crown", label: loc("Controle.Maintenir", { item: item.name }), run: () => maintain(token, effect, item) });
  }
  if ( grappledSelf(token) ) entries.push({ icon: "fa-solid fa-person-running", label: escapeLabel(token), run: event => escapeGrapple(token, { event }) });
  // #409: end a mark the engine put on use (Celestial Revelation's transformation) — the GM or the token's owner.
  for ( const mark of token.isOwner ? marksOf(token.actor) : [] ) {
    entries.push({ icon: "fa-solid fa-circle-stop", label: loc("Menu.MettreFin", { item: mark.name }), run: () => endMark(token.actor, mark) });
  }
  // §16.39 : quitter la Forme sauvage (action Bonus).
  const revert = revertActivityOf(token.actor);
  if ( revert ) entries.push({ icon: "fa-solid fa-paw", label: loc("Forme.Reprendre"), run: event => leaveForm(revert, event) });
  // §498 : une forme prise pour un temps (`changesForm.revertAfter`) — le retour à la main, avant la fin de la durée ou quand elle
  // n'est pas automatique (`auto: false`).
  else if ( token.isOwner && formRevertOf(token) ) entries.push({ icon: "fa-solid fa-rotate-left", label: loc("Forme.Reprendre"), run: () => revertShape(token) });
  // §16.15 : les commandes qui ne visent que l'objet (Main interposée).
  const pilot = pilotOf(token);
  for ( const activity of pilot ? commandActivities(pilot, { self: true }) : [] ) {
    entries.push({ icon: "fa-solid fa-hand", label: loc("Menu.Utiliser", { name: commandLabel(activity) }), run: event => useCommand(token, activity, event) });
  }
  // §169 : retourner la face brûlante d'un Mur de feu qu'il a posé.
  if ( token.isOwner ) for ( const wall of wallsOfCaster(token) ) {
    const item = fromUuidSync(wall.getFlag("dnd5e", "item") ?? "", { strict: false });
    entries.push({ icon: "fa-solid fa-fire", label: loc("MurFace.Retourner", { item: item?.name ?? wall.name }), run: () => flipWallSide(wall) });
  }
  // §187 : ramasser des chausse-trapes, des billes répandues sur sa case ou au contact (hors combat).
  entries.push(...pickUpEntries(token));
  // §188 : allumer une flaque d'huile, une toile, au contact, avec une flamme.
  entries.push(...burningEntries(token));   // §212 : éteindre ses flammes
  entries.push(...igniteEntries(token));
  // §192 : grimper au mur qu'on touche ; en escalade, se laisser tomber.
  entries.push(...climbEntries(token));
  // §238 : s'envoler ou atterrir, selon les vitesses de sa fiche.
  entries.push(...flightEntries(token));
  // §537 : the standing mastery of each weapon that offers a choice (Tactical Master).
  entries.push(...standingMasteryEntries(token));
  // §210 : coups non létaux (comme l'interrupteur de BG3) — activer ou couper, si le réglage de monde l'affiche dans ce menu.
  if ( token.isOwner && token.actor && nonLethalOffered() ) {
    const on = isNonLethal(token.actor);
    entries.push({ icon: on ? "fa-solid fa-hand-fist" : "fa-regular fa-hand-fist", label: loc(on ? "Menu.NonLetalCouper" : "Menu.NonLetalActiver"),
      run: () => setNonLethal(token.actor, !on).then(v => notice(token, loc(v ? "Assomme.Actif" : "Assomme.Inactif"))) });
  }
  // §38.2 : Troc du filou — depuis l'illusion ou depuis son lanceur.
  const swap = transposeOf(token);
  if ( swap ) entries.push({ icon: "fa-solid fa-arrows-rotate", label: loc("Menu.Echanger", { name: shownName(swap.illusion === token ? swap.caster : swap.illusion) }), run: () => transpose(token) });
  if ( canDismiss(token) ) entries.push({ icon: "fa-solid fa-xmark", label: loc("Menu.Renvoyer", { name: shownName(token) }), run: () => dismissPilot(token) });
  // §107 : le familier part dans sa poche dimensionnelle (depuis son token) ; son maître l'en rappelle (depuis le sien).
  entries.push(...familiarEntries(token, token));
  // §490 (B08) : descendre de sa monture.
  entries.push(...mountEntries(token, token));
  // §41.3 : ce token suit quelqu'un.
  const leader = leaderOf(token);
  if ( leader ) entries.push({ icon: "fa-solid fa-person-walking-arrow-right", label: loc("Menu.NePlusSuivre", { name: shownName(leader) }), run: () => unfollow(token) });
  tagEntries(entries, MENU_GROUPS.ACTION);
  pushGroupRoll(entries, token);   // §242 : MJ
  // §102 : les modules voisins ajoutent aussi leurs entrées sur son propre token (hook `tokenMenu`, `target === token`).
  const all = withNeighbourEntries(entries, token, token, false);
  // Le menu remplace le HUD du cœur au clic droit : son propriétaire (pas seulement le MJ) le retrouve par cette entrée.
  // First of all: the last category puts it before the bug report (MNU-84).
  if ( all.length && token.isOwner ) all.unshift(...tokenHudEntries(token));
  return all;
}

/**
 * §107 : sur un familier, « Renvoyer dans sa poche dimensionnelle » (pour qui possède son maître) ; sur le token d'un maître
 * dont la poche garde un familier, « Rappeler X » (son propre token seulement : la case se choisit autour de lui).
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
 * §490 (B08) : monter sur cette créature (ou en descendre), et l'ordre à un compagnon — le geste de son maître, `commands`.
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
