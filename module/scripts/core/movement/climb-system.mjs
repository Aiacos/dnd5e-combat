/**
 * §224: the state of the climbing and falling system — on, the engine aligns each move on the ground, makes creatures climb
 * and fall; off (GM's button, world setting `climbSystem`), one moves freely in height and everyone keeps their elevation
 * (runtime/movement/climb-system.mjs). In a file without imports, in the core: the A* (adapter/movement/path-world.mjs),
 * altitude, climbing and falls read it.
 *
 * Pure: no dependency on Foundry.
 */

let on = true;

/** Is the climbing and falling system on? */
export const climbSystemOn = () => on;

/** Held by runtime/movement/climb-system.mjs, from the world setting. */
export function setClimbSystemState(value) {
  on = value !== false;
}

/** What the system offers (menu entries, ledges): `make()` when on, nothing (without computing it) when it is off. */
export const whileClimbSystem = (make, active=on) => (active ? make() : []);
