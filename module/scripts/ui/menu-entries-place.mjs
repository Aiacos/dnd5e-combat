/**
 * The context menu's entries for a place: a door, a square of the scene, a flight of stairs. Taken out of ui/pointer-menu.mjs.
 */

import { MODULE_ID } from "../constants.mjs";
import { stairsDestinations } from "../adapter/movement/movement.mjs";
import { moveTo, jumpTo, takeStairs } from "../runtime/engine/actions.mjs";
import { doorState, setDoorOpen, setDoorLocked, pickLock, forceDoor, unlockWithKey, lockEntriesFor, hasLockTries, resetLockTries } from "../runtime/movement/doors.mjs";
import { mayUseDoor } from "../runtime/movement/door-reach.mjs";
import { loc } from "../runtime/shared.mjs";
import { MENU_GROUPS, tagEntries } from "../core/table/menu-groups.mjs";

/**
 * §18.24: the door under the mouse — the core notes in `canvas.walls.hover` the wall whose door icon is hovered
 * (door-control.mjs, `_onMouseOver`, only for whoever has the "WALL_DOORS" permission).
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
 * Open / close; in front of a locked door, the key, pick the lock and force (§244); for the GM, lock / unlock, and
 * reset the attempts.
 */
export function doorEntries(token, wall) {
  const state = doorState(wall);
  const entries = [];
  // #470: with no token (the GM's menu), nothing that acts as a creature: no open / close, key, pick or force.
  // Dynamic stack (setting `stackUnfold`): `primary` — what a left click on the door's chip of the dynamic stack does at once.
  if ( token && (state === "open") ) entries.push({ icon: "fa-solid fa-door-closed", label: loc("Menu.Fermer"), primary: true, run: () => setDoorOpen(token, wall, false) });
  else if ( token ) entries.push({ icon: "fa-solid fa-door-open", label: loc("Menu.Ouvrir"), primary: true, run: () => setDoorOpen(token, wall, true) });
  // §244: the key if it is carried, pick the lock, force (except a door that cannot be); an attempt already made says so.
  // MOV-173: from out of reach a player is offered what a closed door offers; the lock's entries, key included, would tell it is locked.
  if ( token && (state === "locked") && mayUseDoor(game.user, wall.document) ) for ( const { method, spent } of lockEntriesFor(token, wall) ) {
    const entry = LOCK_ENTRIES[method];
    const label = loc(entry.label) + (spent ? ` — ${loc("Serrure.Essaye")}` : "");
    entries.push({ icon: entry.icon, label, run: event => entry.run(token, wall, { event }) });
  }
  tagEntries(entries, MENU_GROUPS.DOOR);
  // §247: on the client that builds a door's menu (right click, `api.ui.doorMenu`), hook `dnd5e-combat.doorMenu`:
  // `(entries, { token, wall })` — `token` is null for the GM with no token in hand (#470); `wall` the WallDocument; push
  // `{ icon, label, run(event), group? }` (a trapped door: "Disarm the
  // trap"), placed after those of the engine for the player; nothing else (the hook may fire several times).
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
 * §41.2: on a staircase, ladder or elevator — one entry per level it leads to ("Go up", "Go down").
 */
const STAIRS_ICONS = { up: "fa-solid fa-arrow-up-right-dots", down: "fa-solid fa-arrow-down-wide-short", level: "fa-solid fa-right-left" };
const STAIRS_LABELS = { up: "Menu.Monter", down: "Menu.Descendre", level: "Menu.Rejoindre" };
export function stairsEntries(token, point) {
  return stairsDestinations(token, point).map(d => ({ icon: STAIRS_ICONS[d.direction], label: loc(STAIRS_LABELS[d.direction], { level: d.name }),
    run: () => takeStairs(token, point, d.id) }));
}

/**
 * §208: the entry "Jump up here" (climbing by a jump onto a higher surface: dais, ledge) — in beta, behind a
 * world setting off by default (user's decision, 2026-10-21: of little use for now, it cluttered the menu).
 */
export const HIGH_JUMP_MENU_SETTING = "highJumpMenu";
const highJumpOffered = () => { try { return game.settings.get(MODULE_ID, HIGH_JUMP_MENU_SETTING) === true; } catch { return false; } };

/**
 * §243: neighbouring modules add their entries to a cell's menu (a chest lying on the ground: "Search") through the hook
 * `dnd5e-combat.groundMenu` — `(entries, { token, point })` (`token` is null for the GM with no token in hand, #470), `point` the clicked scene point, each entry `{ icon, label,
 * run(event) }` pushed into `entries`. They go **before** those of the engine (what is on the cell first, then moving there).
 * Like `tokenMenu`, the hook may fire several times for one right click: a listener only adds entries.
 */
function neighbourGroundEntries(token, point) {
  // §243 : `(entries, { token, point })`, a square's menu (right-click, `api.ui.groundMenu`): push `{ icon, label, run(event), group? }`.
  // Placed before the engine's entries; a listener only pushes (the hook fires several times per right-click).
  return neighbourEntries("groundMenu", { token, point });
}

/**
 * The entries that neighbouring modules add through the hook `dnd5e-combat.<name>` — `(entries, context)`, push `{ icon, label,
 * run(event) }`; an entry without a label or without `run` is ignored. `groundMenu` (§243) and `doorMenu` (§247: `{ token,
 * wall }`, the door's WallDocument).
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
