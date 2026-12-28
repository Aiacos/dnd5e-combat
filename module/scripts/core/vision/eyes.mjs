/**
 * Where a creature may look from (DMG 2024, line of sight on a grid): any corner of its space — one clear line is enough. Pure geometry
 * and ranking; the lines themselves are read by adapter/vision/vision.mjs (`viewBetween`).
 */

/** How far a corner is brought in, in grid squares: the same as the lines of cover (adapter/attack/cover.mjs). */
export const EYE_INSET = 0.1;

/**
 * The corners of a space, each brought towards its centre so that a zone touching the very corner does not count.
 * @param {Array<{x: number, y: number}>} vertices  The outline of the space: four corners of a square space (whatever its size), the
 *                                                  vertices of a hexagonal one.
 * @param {{x: number, y: number, elevation?: number}} centre
 * @param {number} inset  In pixels, along each axis for a square corner.
 */
export function eyePoints(vertices, centre, inset) {
  return vertices.map(({ x, y }) => {
    const dx = x - centre.x, dy = y - centre.y;
    const length = Math.hypot(dx, dy);
    const k = (length > 0) ? Math.max(0, 1 - ((inset * Math.SQRT2) / length)) : 0;
    return { x: centre.x + (dx * k), y: centre.y + (dy * k), elevation: centre.elevation };
  });
}

/** How much a line stops sight: 0 clear (one's own darkness, seen through, included), 1 darkness (some senses pierce it), 2 mist. */
export function sightBlock({ fog=false, darkness=false }={}) {
  return fog ? 2 : (darkness ? 1 : 0);
}
