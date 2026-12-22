/**
 * The context menu's entries for a place: a door, a square of the scene, a flight of stairs. Taken out of ui/pointer-menu.mjs.
 */

import { MODULE_ID } from "../constants.mjs";
import { stairsDestinations } from "../adapter/movement/movement.mjs";
import { moveTo, jumpTo, takeStairs } from "../runtime/engine/actions.mjs";
import { doorState, setDoorOpen, setDoorLocked, pickLock, forceDoor, unlockWithKey, lockEntriesFor, hasLockTries, resetLockTries } from "../runtime/movement/doors.mjs";
import { mayUseDoor } from "../runtime/movement/door-reach.mjs";
import { loc } from "../runtime/shared.mjs";
import { MENU_GROUPS, squareEntries, tagEntries } from "../core/table/menu-groups.mjs";
import { createOnCanvasActive } from "../runtime/table/create-on-canvas.mjs";

/**
 * §18.24 : la porte sous la souris — le cœur note dans `canvas.walls.hover` le mur dont on survole l'icône de porte
 * (door-control.mjs, `_onMouseOver`, seulement pour qui a le droit « WALL_DOORS »).
 */
export function hoveredDoor() {
  const wall = canvas.walls?.hover;
  return (wall?.isDoor && wall.doorControl?.visible !== false) ? wall : null;
}

const LOCK_ENTRIES = {
  key: { icon: "fa-solid fa-key", label: "Serrure.AvecCle", run: (token, wall) => unlockWithKey(token, wall) },
  pick: { icon: "fa-solid fa-unlock-keyhole", label: "Menu.Crocheter", run: (token, wall, options) => pickLock(token, wall, options) },
  force: { icon: "fa-solid fa-hand-fist", label: "Menu.Forcer", run: (token, wall, options) => forceDoor(token, wall, options) }
};

/**
 * Ouvrir / fermer ; devant une porte verrouillée, la clé, crocheter et forcer (§244) ; pour le MJ, verrouiller / déverrouiller, et
 * remettre les essais à zéro.
 */
export function doorEntries(token, wall) {
  const state = doorState(wall);
  const entries = [];
  // #470: with no token (the GM's menu), nothing that acts as a creature: no open / close, key, pick or force.
  if ( token && (state === "open") ) entries.push({ icon: "fa-solid fa-door-closed", label: loc("Menu.Fermer"), run: () => setDoorOpen(token, wall, false) });
  else if ( token ) entries.push({ icon: "fa-solid fa-door-open", label: loc("Menu.Ouvrir"), run: () => setDoorOpen(token, wall, true) });
  // §244 : la clé si on la porte, crocheter, forcer (sauf porte qui ne le peut pas) ; un essai déjà fait le dit.
  // MOV-173: from out of reach a player is offered what a closed door offers; the lock's entries, key included, would tell it is locked.
  if ( token && (state === "locked") && mayUseDoor(game.user, wall.document) ) for ( const { method, spent } of lockEntriesFor(token, wall) ) {
    const entry = LOCK_ENTRIES[method];
    const label = loc(entry.label) + (spent ? ` — ${loc("Serrure.Essaye")}` : "");
    entries.push({ icon: entry.icon, label, run: event => entry.run(token, wall, { event }) });
  }
  tagEntries(entries, MENU_GROUPS.DOOR);
  // §247 : sur le client qui construit le menu d'une porte (clic droit, `api.ui.doorMenu`), hook `dnd5e-combat.doorMenu` :
  // `(entries, { token, wall })` — `token` is null for the GM with no token in hand (#470); `wall` le WallDocument ; pousser `{ icon, label, run(event), group? }` (une porte piégée : « Désamorcer le
  // piège »), placées après celles du moteur pour le joueur ; rien d'autre (le hook peut partir plusieurs fois).
  entries.push(...neighbourEntries("doorMenu", { token, wall: wall.document }));
  if ( game.user.isGM && (state !== "open") ) {
    const locked = state === "locked";
    entries.push({ icon: locked ? "fa-solid fa-lock-open" : "fa-solid fa-lock", label: loc(locked ? "Menu.Deverrouiller" : "Menu.Verrouiller"),
      run: () => setDoorLocked(wall, !locked), group: MENU_GROUPS.GM });
    if ( locked && hasLockTries(wall) ) entries.push({ icon: "fa-solid fa-rotate-left", label: loc("Serrure.RemettreEssais"), run: () => resetLockTries(wall), group: MENU_GROUPS.GM });
  }
  return entries;
}

/**
 * §41.2 : sur un escalier, une échelle ou un ascenseur — une entrée par niveau où il mène (« Monter », « Descendre »).
 */
const STAIRS_ICONS = { up: "fa-solid fa-arrow-up-right-dots", down: "fa-solid fa-arrow-down-wide-short", level: "fa-solid fa-right-left" };
const STAIRS_LABELS = { up: "Menu.Monter", down: "Menu.Descendre", level: "Menu.Rejoindre" };
export function stairsEntries(token, point) {
  return stairsDestinations(token, point).map(d => ({ icon: STAIRS_ICONS[d.direction], label: loc(STAIRS_LABELS[d.direction], { level: d.name }),
    run: () => takeStairs(token, point, d.id) }));
}

/**
 * §208 : l'entrée « Sauter en hauteur ici » (monter d'un saut sur une surface plus haute : estrade, rebord) — en bêta, derrière un
 * réglage de monde désactivé par défaut (décision de l'utilisateur, 2026-10-21 : peu utile pour l'instant, elle encombrait le menu).
 */
export const HIGH_JUMP_MENU_SETTING = "highJumpMenu";
const highJumpOffered = () => { try { return game.settings.get(MODULE_ID, HIGH_JUMP_MENU_SETTING) === true; } catch { return false; } };

/**
 * §243 : les modules voisins ajoutent leurs entrées au menu d'une case (un coffre posé au sol : « Fouiller ») par le hook
 * `dnd5e-combat.groundMenu` — `(entries, { token, point })` (`token` is null for the GM with no token in hand, #470), `point` le point de la scène cliqué, chaque entrée `{ icon, label,
 * run(event) }` poussée dans `entries`. Elles passent **avant** celles du moteur (ce qui est sur la case d'abord, puis s'y déplacer).
 * Comme `tokenMenu`, le hook peut partir plusieurs fois pour un même clic droit : un écouteur ne fait qu'ajouter des entrées.
 */
function neighbourGroundEntries(token, point) {
  // §243 : `(entries, { token, point })`, a square's menu (right-click, `api.ui.groundMenu`): push `{ icon, label, run(event), group? }`.
  // Reserved `group: "create"`: creates something here, shown only to a GM whose « Create on canvas » is on, never to a player (MNU-91). Placed before the engine's
  // entries; a listener only pushes (the hook fires several times per right-click).
  return squareEntries(neighbourEntries("groundMenu", { token, point }), createOnCanvasActive());
}

/**
 * Les entrées qu'ajoutent les modules voisins par le hook `dnd5e-combat.<name>` — `(entries, context)`, pousser `{ icon, label,
 * run(event) }` ; une entrée sans libellé ou sans `run` est ignorée. `groundMenu` (§243) et `doorMenu` (§247 : `{ token, wall }`, le
 * WallDocument de la porte).
 */
function neighbourEntries(name, context) {
  const entries = [];
  Hooks.callAll(`${MODULE_ID}.${name}`, entries, context);
  return entries.filter(e => e && (typeof e.run === "function") && e.label);
}

export function groundEntries(token, point) {
  // #470: with no token (the GM's menu), only the neighbours' entries: stairs, move and jump need a creature.
  if ( !token ) return neighbourGroundEntries(null, point);
  const high = highJumpOffered();
  return [
    ...neighbourGroundEntries(token, point),
    ...tagEntries([
      ...stairsEntries(token, point),
      { icon: "fa-solid fa-person-walking", label: loc("Menu.SeDeplacer"), run: () => moveTo(token, point) },
      { icon: "fa-solid fa-person-running", label: loc("Menu.Sauter"), run: () => jumpTo(token, point, { highOffered: high }) },
      ...(high ? [{ icon: "fa-solid fa-arrow-up-from-ground-water", label: loc("Menu.SauterHauteur"),
        run: () => jumpTo(token, point, { high: true, highOffered: true }) }] : [])
    ], MENU_GROUPS.MOVE)
  ];
}
