/**
 * §220: the "Theater of the Mind" state — all the engine's automations turned off (runtime/table/theater.mjs). In a separate
 * file, without import: the router reads it at each hook (runtime/router.mjs), and the router is imported by almost the whole
 * engine.
 */

let active = false;

/** Is Theater of the Mind active (automations switched off)? */
export const theaterActive = () => active;

/** Held by runtime/table/theater.mjs, according to the world setting. */
export function setTheaterState(on) {
  active = !!on;
}
