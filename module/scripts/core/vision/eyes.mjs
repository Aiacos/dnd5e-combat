/**
 * Where a creature may look from, and where it may be seen (DMG 2024, line of sight on a grid): from any corner of its space to any part
 * of the other's — one clear line is enough. Pure geometry and ranking; the lines themselves are read by adapter/vision/vision.mjs
 * (`viewBetween`).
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

/**
 * The clear lines between two spaces other than from the first eye to the first end (the centres, already read as `view.blocked`), one at a
 * time: stop at the first that will do. On the way, `view.blocked` becomes the least blocked line read. A line stops at least what covers
 * one of its two points: it is not read when that alone cannot beat the best so far — a space wholly covered costs its points only.
 * @template P
 * @param {{blocked: object}} view
 * @param {{eyes: P[], ends: P[], read: (from: P, to: P) => object, usable: (centre: P, point: P) => boolean}} lines  `read`: what
 *   stops one line; `usable`: may this corner be used, seen from the centre of its own space (no wall between)?
 * @returns {Generator<{eye: P, end: P}>}
 */
export function* clearLines(view, { eyes, ends, read, usable }) {
  const covers = new Map(), usables = new Map();
  const once = (memo, point, compute) => {
    if ( !memo.has(point) ) memo.set(point, compute());
    return memo.get(point);
  };
  const hopeless = level => (level > 0) && (level >= sightBlock(view.blocked));
  const cover = point => once(covers, point, () => sightBlock(read(point, point)));
  const allowed = (points, point) => (point === points[0]) || once(usables, point, () => usable(points[0], point));
  for ( const eye of eyes ) {
    if ( hopeless(cover(eye)) ) continue;
    for ( const end of ends ) {
      if ( ((eye === eyes[0]) && (end === ends[0])) || hopeless(cover(end)) ) continue;
      const line = read(eye, end), level = sightBlock(line);
      if ( hopeless(level) || !allowed(eyes, eye) || !allowed(ends, end) ) continue;
      if ( level < sightBlock(view.blocked) ) view.blocked = line;
      if ( !level ) yield { eye, end };
    }
  }
}
