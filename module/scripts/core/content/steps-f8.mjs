/**
 * Heroes of Faerun F8, lot B1: validation of the steps this lot adds. Pure.
 */
import { isObject } from "./shared.mjs";

/**
 * `inspire` — after a window's use, the creature picks an ally in reach who perceives it and lacks Heroic Inspiration; the ally receives it.
 * Only on `attackHits`, with a "use" step: { within, units, perceives? }.
 * @param {object} step
 * @param {object} declaration  The canonical declaration.
 * @param {string} at
 * @returns {string[]}
 */
export function inspireStepErrors(step, declaration, at) {
  const errors = [];
  const keys = ["type", "within", "units", "perceives"];
  if ( !Number.isFinite(step.within) || (step.within <= 0) || (typeof step.units !== "string") || !step.units
    || !Object.keys(step).every(k => keys.includes(k)) || (("perceives" in step) && (step.perceives !== true)) ) {
    errors.push(`${at}: "inspire" takes { within, units, perceives?: true }`);
  }
  if ( !declaration.on.includes("attackHits") || !declaration.do.some(x => isObject(x) && (x.type === "use")) ) {
    errors.push(`${at}: "inspire" requires the attackHits moment and a "use" step`);
  }
  return errors;
}
