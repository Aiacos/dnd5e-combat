/**
 * MOV-178 (SRD 5.2, "Moving Around Other Creatures"): a creature that somehow ends a turn in a space with another creature has the Prone
 * condition, unless it is Tiny or of a larger size than the other creature. Pure: no Foundry here.
 */

/**
 * Does what this summoning rule places have a body in its space? Not a piloted object (Spiritual Weapon, Flaming Sphere), nor what never
 * enters combat (a spirit's zone, an image, a sensor, a light) unless it can be hurt (Unseen Servant, Phantom Steed). No rule: yes.
 * @param {{pilot?: object, initiative?: string, vanishesAtZero?: boolean, vanishesWhenHurt?: boolean}|null} summon
 */
export function summonHasBody(summon) {
  if ( summon?.pilot ) return false;
  return (summon?.initiative !== "none") || (summon.vanishesAtZero === true) || (summon.vanishesWhenHurt === true);
}

/** Do two vertical extents share some height? Feet on a head do not: a flier just above a creature is not in its space. */
export const heightsCross = (a, b) => (a.bottom < b.top - 1e-6) && (b.bottom < a.top - 1e-6);

/** dnd5e's numerical size of a Tiny creature (`CONFIG.DND5E.actorSizes`). */
const TINY = 0;

/**
 * Which of the creatures sharing the space make this one fall? Those it is not larger than; none when it is Tiny.
 * @template {{size: number}} T
 * @param {number} size   Numerical size of the creature whose turn ends.
 * @param {T[]} others    The creatures in its space, each with its numerical size.
 * @returns {T[]}
 */
export function proneFrom(size, others) {
  return (size === TINY) ? [] : others.filter(other => size <= other.size);
}
