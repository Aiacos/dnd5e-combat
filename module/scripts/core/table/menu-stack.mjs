/**
 * Stacked elements under the pointer (spec MNU-101 to MNU-109): in what order the menu offers them, and what name a user may read.
 * Pure: no Foundry.
 */

/** From how many elements the menu shows portraits: with a single one, the menu is the one of always (MNU-102). */
export const STACK_MIN = 2;

/**
 * MNU-101: the elements in the order of their portraits — the one under the pointer first, then by elevation, then by sort, highest
 * first; what is equal keeps its order.
 * @template {{ id: string, elevation?: number, sort?: number }} E
 * @param {E[]} elements
 * @param {string|null} [first]  the id of the element under the pointer
 * @returns {E[]}
 */
export function orderStack(elements, first=null) {
  const rank = e => (e.id === first ? 0 : 1);
  return [...elements].sort((a, b) => (rank(a) - rank(b)) || ((b.elevation ?? 0) - (a.elevation ?? 0)) || ((b.sort ?? 0) - (a.sort ?? 0)));
}

/** The core's token display modes that let everyone read a name (`CONST.TOKEN_DISPLAY_MODES`): hovered by anyone, always for everyone. */
const NAME_FOR_ALL = Object.freeze([30, 50]);

/**
 * MNU-105: may this user read this token's name? The GM and its owner always; anyone else only when Foundry shows the name to all,
 * and never when the engine hides who the creature is (heard or located, not seen: `veiled`).
 * @param {{ isGM?: boolean, owner?: boolean, displayName?: number, veiled?: boolean }} context
 */
export const nameReadable = ({ isGM=false, owner=false, displayName=0, veiled=false }={}) =>
  !veiled && (isGM || owner || NAME_FOR_ALL.includes(displayName));
