/**
 * Core#319: the engine opens and closes doors through the core's own door click, `DoorControl#_onMouseDown`
 * (client/canvas/containers/elements/door-control.mjs), never by writing `ds` itself. Modules that react to a door being used wrap that
 * method rather than listen to `updateWall`: Monk's Active Tiles fires its door triggers (open, close, "check lock") only from its wrapper
 * of `_onMouseDown` (monks-active-tiles.js, `doorControl` → `triggerDoor`). A plain `wall.document.update({ ds })` changes the door but
 * leaves those modules blind — the tile that swaps a door's picture never fired when DAS opened the door for a selected token.
 *
 * The core method toggles: it is called only when the door must change, and it keeps the core's checks (WALL_DOORS permission, pause for
 * players, the "test" sound on a locked door, no sound for a GM holding Alt). Without a drawn door control (no canvas, a door on a level that
 * is not drawn), the state is written directly, as before.
 */

/** A left click on the door control, as the core's pointer handler receives it. */
function leftClickOn(control) {
  let event = null;
  try {
    const Federated = globalThis.PIXI?.FederatedPointerEvent;
    const boundary = globalThis.canvas?.app?.renderer?.events?.rootBoundary;
    if ( Federated && boundary ) event = new Federated(boundary);
  } catch { event = null; }
  event ??= { stopPropagation() {}, preventDefault() {} };
  for ( const [key, value] of Object.entries({ button: 0, type: "pointerdown", target: control, currentTarget: control }) ) {
    try { event[key] = value; }
    catch { Object.defineProperty(event, key, { value, configurable: true }); }
  }
  return event;
}

/** The drawn door control of a wall (placeable or document), or null. */
function controlOf(wall) {
  const placeable = (wall?.documentName === "Wall") ? wall.object : (wall?.document ? wall : null);
  const control = placeable?.doorControl;
  return (control && !control.destroyed && (typeof control._onMouseDown === "function")) ? control : null;
}

/**
 * Click a door the way a player clicks its icon: open a closed door, close an open one, test the lock of a locked one (the core plays the
 * handle sound; Monk's Active Tiles fires its "check lock" trigger).
 * @param {Wall|WallDocument} wall
 * @returns {Promise<boolean>}  true when the core click ran, false when the door has no drawn control
 */
export async function clickDoor(wall) {
  const control = controlOf(wall);
  if ( !control ) return false;
  await control._onMouseDown(leftClickOn(control));
  return true;
}

/**
 * Bring a door to an open or closed state through the core's door click (see the file header). A locked door is left locked.
 * @param {Wall|WallDocument} wall
 * @param {boolean} open
 * @returns {Promise<boolean>}  whether the door is now in the wanted state
 */
export async function setDoorState(wall, open) {
  const doc = wall?.document ?? wall;
  if ( !doc ) return false;
  const states = CONST.WALL_DOOR_STATES;
  const wanted = open ? states.OPEN : states.CLOSED;
  if ( doc.ds === wanted ) return true;
  if ( doc.ds === states.LOCKED ) return false;
  if ( !(await clickDoor(wall)) ) await doc.update({ ds: wanted });
  return doc.ds === wanted;
}

/**
 * Ask `mayTest(wall document)` before a click tests a locked door. The core plays the handle sound there without writing anything, so no
 * hook can refuse it. The class the core builds its door icons from is extended, whichever it is: a module wrapping the click is still
 * called, except by a refused one. What the core refuses by itself (another button, no right on doors, the pause) is left to it.
 * Called at "init", before any icon is drawn.
 * @param {(wall: WallDocument) => boolean} mayTest
 */
export function guardLockedDoors(mayTest) {
  const Base = CONFIG.Canvas?.doorControlClass;
  if ( !Base ) return;   // no canvas classes: the reference generator loads the module outside Foundry
  CONFIG.Canvas.doorControlClass = class extends Base {
    _onMouseDown(event) {
      const wall = this.wall.document;
      const tests = (event.button === 0) && (wall.ds === CONST.WALL_DOOR_STATES.LOCKED) && game.user.can("WALL_DOORS")
        && (game.user.isGM || !game.paused);
      if ( tests && !mayTest(wall) ) {
        event.stopPropagation();
        return false;
      }
      return super._onMouseDown(event);
    }
  };
}

/** How long a walk waits at a door that did not open at once (a neighbour module asking its GM first), and how often it looks. */
const OPENING_MS = 1500;
const LOOK_MS = 50;

/**
 * Open the door a walk has reached. A neighbour module may hold the write back (`preUpdateWall` returning false: a trapped door) and make
 * it again a moment later: wait for it a little. False when the door stays closed: the walk ends there, and must not look for a way around
 * a door somebody holds closed (MOV-176).
 * @param {Wall|WallDocument} wall
 * @returns {Promise<boolean>}  whether the door is open
 */
export async function openOnTheWay(wall) {
  if ( await setDoorState(wall, true) ) return true;
  const doc = wall?.document ?? wall;
  const until = Date.now() + OPENING_MS;   // the clock, not the looks counted: a hidden tab slows its timers to one a second
  while ( Date.now() < until ) {
    await new Promise(resolve => setTimeout(resolve, LOOK_MS));
    if ( doc?.ds === CONST.WALL_DOOR_STATES.OPEN ) return true;
  }
  return false;
}
