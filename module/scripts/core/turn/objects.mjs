/**
 * The objects a creature uses (Utilize action), and the effect that forbids them (content key `noObjects`: Gaseous Form, Wind Walk).
 * `noAttacksOrSpells` alone says nothing of objects. Pure.
 */

/** The objects whose use is the Utilize action (PHB 2024): neither weapon, nor spell, nor feature. */
export const UTILIZE_TYPES = new Set(["consumable", "tool", "loot", "equipment", "container"]);

/** Does this content entry, of an effect the creature carries, refuse it an item of this type? */
export const refusesObject = (entry, type) => (entry?.noObjects === true) && UTILIZE_TYPES.has(type);
