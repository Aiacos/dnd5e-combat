/**
 * MOV-178 (SRD 5.2, "Moving Around Other Creatures"): a creature that somehow ends a turn in a space with another creature has the Prone
 * condition, unless it is Tiny or of a larger size than the other creature. Pure: no Foundry here.
 */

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
