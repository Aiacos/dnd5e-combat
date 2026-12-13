/**
 * Issue #409 — `useMark`: using one of the listed activities puts the engine's own timed effect on the user, named after the item.
 * Celestial Revelation: the book's item leaves an effect on the aasimar for one form only (Heavenly Wings); the once-per-turn extra
 * damage rides on this mark instead, whatever the form. The mark's id is the activity's own (16 characters, unique on the actor):
 * the `*.hasEffect` facts with `{ item, effect: <activity id> }` tell the forms apart with no fact of their own. A new use of the
 * item replaces its previous mark. Pure rules, no Foundry.
 */

import { isDocId, isObject } from "../content/shared.mjs";

/** The flag the mark carries (`flags.dnd5e-combat.useMark`): `{ item: <item uuid>, activity: <activity id> }`. */
export const USE_MARK_FLAG = "useMark";

const UNITS = Object.freeze(["seconds", "minutes", "hours", "days", "rounds", "turns"]);

/** The errors of a `useMark` declaration (suffixes after `useMark`). Empty = valid. */
export function useMarkErrors(m) {
  if ( !isObject(m) ) return [": { activities, duration }"];
  const errors = [];
  if ( !Array.isArray(m.activities) || !m.activities.length || !m.activities.every(isDocId) ) errors.push(".activities: a list of activity ids");
  const d = m.duration;
  if ( !isObject(d) || !(Number.isFinite(d.value) && (d.value > 0)) || !UNITS.includes(d.units)
    || Object.keys(d).some(k => !["value", "units"].includes(k)) ) errors.push(`.duration: { value > 0, units: ${UNITS.join(" | ")} }`);
  for ( const key of Object.keys(m) ) if ( !["activities", "duration"].includes(key) ) errors.push(`.${key}: unknown key`);
  return errors;
}

/** Does using this activity put the item's mark? */
export const marksUse = (rule, activityId) => isObject(rule) && Array.isArray(rule.activities) && rule.activities.includes(activityId);

/**
 * The mark's effect data, created with `keepId`: its id is the activity's.
 * @param {{ rule: object, item: { name: string, img?: string, uuid: string }, activityId: string, moduleId: string }} args
 */
export function useMarkData({ rule, item, activityId, moduleId }) {
  return {
    _id: activityId, name: item.name, img: item.img ?? null, origin: item.uuid, transfer: false,
    duration: { value: rule.duration.value, units: rule.duration.units },
    flags: { [moduleId]: { [USE_MARK_FLAG]: { item: item.uuid, activity: activityId } } }
  };
}

/** A mark whose duration ran out (`duration.secondsRemaining`, else `remaining`, as the core prepares them: 0 or less once spent). */
export const markSpent = remaining => Number.isFinite(remaining) && (remaining <= 0);
