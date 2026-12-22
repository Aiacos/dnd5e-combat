/**
 * MOV-172 to MOV-175: a player uses a door only from close by. Foundry's click on a door icon checks no distance; whatever writes the
 * door's state on a player's client (the icon, a macro, another module) is refused here, before it leaves that client, with one plain
 * sentence and nothing to force. DAS · Loot & Trade refuses a trapped door with the very same sentence: were the two to differ, or were
 * only trapped doors to refuse, the refusal would give the trap away. Core's own handler is there first (registered at "init").
 * Theatre of the mind silences this route like the others (runtime/router.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { DOOR_REACH_FEET, boxToSegment } from "../../core/movement/door-reach.mjs";
import { clickDoor, guardLockedDoors, openOnTheWay } from "../../adapter/movement/door-click.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { route } from "../router.mjs";
import { loc } from "../shared.mjs";
import { theaterActive } from "../table/theater-state.mjs";

export const DOOR_REACH_SETTING = "doorReach";

/** Is this token close enough to the door, on one of the door's levels? Documents; a door has no height in Foundry, so elevation is not asked. */
export function reachesDoor(token, wall) {
  const scene = wall.parent;
  if ( token.parent !== scene ) return false;
  if ( wall.levels?.size && !wall.levels.has(token._source.level) ) return false;
  const { size, sizeX=size, sizeY=size, distance, units } = scene.grid;
  const { x, y, width, height } = token._source;
  const px = boxToSegment({ x, y, width: (width ?? 1) * sizeX, height: (height ?? 1) * sizeY }, wall.c);
  return ((px / size) * distance) <= lengthIn(DOOR_REACH_FEET, "ft", units) + 1e-6;
}

/**
 * May this user use this door? A GM always; a player when one of their tokens reaches it (`by`: that token alone).
 * @param {User} user
 * @param {WallDocument} wall
 * @param {TokenDocument|null} [by]
 */
export function mayUseDoor(user, wall, by=null) {
  if ( user.isGM || theaterActive() || (game.settings.get(MODULE_ID, DOOR_REACH_SETTING) !== true) ) return true;
  const tokens = by ? [by] : wall.parent.tokens.filter(t => t.actor?.testUserPermission(user, "OWNER"));
  return tokens.some(t => reachesDoor(t, wall));
}

/** What the user is told, by what they wanted; the opening's sentence is Loot & Trade's, which never refuses the two others. */
const SENTENCES = { open: "Porte.TropLoin", close: "Porte.TropLoinFermer", lock: "Porte.TropLoinSerrure" };

/** The same question for this client's user, who is told when the answer is no. `wish`: "open", "close" or "lock". */
export function doorInReach(wall, wish, by=null) {
  if ( mayUseDoor(game.user, wall, by) ) return true;
  ui.notifications.warn(loc(SENTENCES[wish]));
  return false;
}

/**
 * A locked door tried by hand. Core#319: the core's click plays the handle sound, and modules that wrap it see the try (Monk's Active Tiles'
 * "check lock" trigger). From too far (nobody walks up to a door without squares), only what a closed door would answer (MOV-173).
 * @param {Wall|WallDocument} wall
 */
export async function tryLocked(wall) {
  const doc = wall.document ?? wall;
  if ( !doorInReach(doc, "open") ) return;
  if ( !(await clickDoor(wall)) ) (doc.object ?? wall)._playDoorSound?.("test");
  ui.notifications.info(loc("Porte.Verrouillee"));
}

/** The door a walk has reached: opened, or tried if it is locked (MOV-122). False when it stays shut: the walk ends there. */
export async function openReached(wall) {
  if ( (wall.document ?? wall).ds !== CONST.WALL_DOOR_STATES.LOCKED ) return openOnTheWay(wall);
  await tryLocked(wall);
  return false;
}

function onPreUpdateWall(wall, changes) {
  if ( !("ds" in changes) || (changes.ds === wall.ds) || !wall.isDoor ) return;
  const { OPEN, LOCKED } = CONST.WALL_DOOR_STATES;
  const wish = (changes.ds === OPEN) ? "open" : ((changes.ds === LOCKED) || (wall.ds === LOCKED)) ? "lock" : "close";
  if ( !doorInReach(wall, wish) ) return false;
}

export function registerDoorReach() {
  game.settings.register(MODULE_ID, DOOR_REACH_SETTING, {
    name: `DND5ECOMBAT.Reglage.${DOOR_REACH_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${DOOR_REACH_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  // MOV-173: a far locked door answers like a far closed one; the handle sound would tell them apart.
  guardLockedDoors(wall => doorInReach(wall, "open"));
  route("preUpdateWall", onPreUpdateWall, { cancellable: true, label: "door out of reach" });
}
