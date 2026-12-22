/** MOV-172: how far a door is from a creature that wants to use it. Pure geometry, in any one unit (pixels here). */

/** The reach, in feet: a creature in contact, or with one 5-foot square between itself and the door. Every square the engine walks to touches it. */
export const DOOR_REACH_FEET = 5;

const pointToSegment = (px, py, [x1, y1, x2, y2]) => {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = (dx * dx) + (dy * dy);
  const t = len2 ? Math.max(0, Math.min(1, (((px - x1) * dx) + ((py - y1) * dy)) / len2)) : 0;
  return Math.hypot(px - (x1 + (t * dx)), py - (y1 + (t * dy)));
};

/** Does the segment enter the rectangle (its edge included)? Its part inside each pair of sides is narrowed until nothing is left. */
function enters({ x, y, width, height }, [x1, y1, x2, y2]) {
  let from = 0, to = 1;
  for ( const [start, delta, min, max] of [[x1, x2 - x1, x, x + width], [y1, y2 - y1, y, y + height]] ) {
    if ( !delta ) {
      if ( (start < min) || (start > max) ) return false;
      continue;
    }
    const a = (min - start) / delta, b = (max - start) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}

/**
 * The shortest distance between a creature's footprint and a door, 0 when they touch.
 * @param {{x: number, y: number, width: number, height: number}} box
 * @param {number[]} segment  `[x1, y1, x2, y2]`, as a wall stores it
 */
export function boxToSegment(box, segment) {
  if ( enters(box, segment) ) return 0;
  const { x, y, width, height } = box;
  const [x1, y1, x2, y2] = segment;
  const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([px, py]) => pointToSegment(px, py, segment));
  const ends = [[x1, y1], [x2, y2]].map(([px, py]) => Math.hypot(Math.max(x - px, 0, px - (x + width)), Math.max(y - py, 0, py - (y + height))));
  return Math.min(...corners, ...ends);
}
