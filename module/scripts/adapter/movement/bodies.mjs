/**
 * What, on the scene, is not a creature (SPEC §16.60): an engine-driven object (Spiritual Weapon, Flaming
 * Sphere: flag `dnd5e-combat.object`, §16.15). Neither target, nor obstacle, nor ally, nor enemy; it gives no cover and takes
 * no area effects. (Until 0.149: also an Item Piles pile of objects on the ground, a token — removed in §44; what a creature
 * drops is placed by a neighboring module, which makes it a region and a tile.)
 */

import { MODULE_ID } from "../../constants.mjs";

/**
 * The dnd5e actor types that are never a creature: a group (a neighboring module's loot container, the party
 * of adventurers) and an encounter. §260: placed on a scene, they were caught in areas, which waited forever for their
 * save.
 */
const NON_CREATURE_TYPES = Object.freeze(["group", "encounter"]);

/** §271: a 2024 Dungeon Master's Guide trap — an NPC with the custom creature type "Trap" (or "Piège"), even placed without the mark. */
const TRAP_TYPE = /^(traps?|pièges?)$/i;
const isTrapActor = actor => (actor?.system?.details?.type?.value === "custom") && TRAP_TYPE.test(String(actor.system.details.type.custom ?? "").trim());

/** Not a creature: driven object, actor of a type that is never one, or trap. */
export function isObjectToken(token) {
  return !!token?.flags?.[MODULE_ID]?.object || NON_CREATURE_TYPES.includes(token?.actor?.type) || isTrapActor(token?.actor);
}

/**
 * Can this object's token be struck? A neighbour module says so with the token flag `flags.dnd5e-combat.attackable: true` (a destructible
 * trap; AOE-221, STK-103): it is then aimed at, attacked by a click or from the menu, hurt by an area. It stays an object for all the
 * rest: never a combatant (TRN-162), no reaction of its own nor to it (REA-117), in no list of creatures (AOE-222). Remove the flag and it
 * is as before. The module answers for the token's Hit Points, its disposition (a click attacks an enemy) and the conditions it refuses.
 * No effect on a creature, which needs no mark.
 */
export const isAttackableObject = token => (token?.flags?.[MODULE_ID]?.attackable === true) && isObjectToken(token);

/** An object nothing strikes: every object, unless marked attackable. What damages all that stands in a place asks this one. */
export const cannotBeStruck = token => isObjectToken(token) && !isAttackableObject(token);
