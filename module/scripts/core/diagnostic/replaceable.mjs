/**
 * Issue #456: which items a diagnostic repair may replace by their official version (delete, then create the official data under the
 * same id). A class, subclass, background or species, and any item with advancements, keeps the sheet's state in those advancements
 * (`system.levels`, `system.hd.spent`, hit points per level, chosen skills, granted items…): the official copy starts empty, so a
 * level 5 character came back at level 1. Pure: no Foundry dependency.
 */

/** Item types never replaced: their state is the character's build. */
export const BY_HAND_TYPES = new Set(["class", "subclass", "background", "race"]);

const advancementsOf = data => Object.values(data?.system?.advancement ?? {});

/**
 * May the repair replace this item by its official version?
 * @param {object} own        The item's source data.
 * @param {object} official   The official item's source data.
 * @returns {boolean}
 */
export function replaceable(own, official) {
  if ( BY_HAND_TYPES.has(own?.type) || BY_HAND_TYPES.has(official?.type) ) return false;
  return !advancementsOf(own).length && !advancementsOf(official).length;
}

/** A recorded value holds something: a non-empty array, object or string, a number, `true`. */
function filled(value) {
  if ( Array.isArray(value) ) return value.some(filled);
  if ( value && (typeof value === "object") ) return Object.values(value).some(filled);
  if ( typeof value === "string" ) return value.length > 0;
  return (typeof value === "number") || (value === true);
}

/**
 * The advancements of `own` whose recorded value (`advancement.value`: chosen traits, items added by a grant or a choice, an ability
 * score improvement or a feat, a size, a subclass, hit points) is filled and differs from the reference's value for the same
 * advancement — what a replacement by `reference` would lose. A default the reference carries too (`{ type: "asi" }`) is not a choice.
 * @param {object} own         The item's source data.
 * @param {object} reference   The reference item's source data.
 * @returns {string[]}  Advancement ids.
 */
export function recordedChoices(own, reference) {
  const ref = new Map(advancementsOf(reference).map(a => [a?._id, a?.value]));
  return advancementsOf(own).filter(a => filled(a?.value) && (JSON.stringify(a.value) !== JSON.stringify(ref.get(a?._id) ?? {})))
    .map(a => a._id);
}
