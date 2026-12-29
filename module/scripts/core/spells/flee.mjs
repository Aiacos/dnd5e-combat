/**
 * §147: fleeing through the Reaction (Dissonant Whispers) — what can be computed without Foundry.
 *
 * Pure functions, no dependency on Foundry.
 */

/**
 * The gaps to try, in cells, from farthest to nearest: "as far as its Speed allows" — the current gap plus the Speed in cells,
 * then one less each time a wall or an obstacle makes the targeted gap unreachable, down to one more than the current gap.
 * @param {number} from   The current gap (0: in contact).
 * @param {number} cells  The Speed, in cells.
 * @returns {number[]}
 */
export function fleeGaps(from, cells) {
  const out = [];
  for ( let gap = from + cells; gap > from; gap-- ) out.push(gap);
  return out;
}

/**
 * Arcana family 4 (`withdraw`, Masterful Shots): the squares a reaction's move away gives — `fraction` of the Speed, whole squares.
 * @param {number} speed      The Speed, in scene units.
 * @param {number} fraction   The share of it (0.5: half the Speed).
 * @param {number} distance   The size of a square, in scene units.
 * @returns {number}
 */
export function withdrawCells(speed, fraction, distance) {
  if ( !(speed > 0) || !(fraction > 0) || !(distance > 0) ) return 0;
  return Math.floor(((speed * fraction) / distance) + 1e-6);
}
