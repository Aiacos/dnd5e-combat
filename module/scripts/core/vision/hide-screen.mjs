/**
 * Naturally Stealthy (Halfling, SRD 5.2): "you can take the Hide action even when you are obscured only by a
 * creature that is at least one size larger than you". To hide, the engine requires that no enemy sees you; a creature does not
 * block sight. For the bearer of this trait, an enemy whose line of sight passes through the space of such a creature no longer
 * counts. Pure functions: points and rectangles in pixels.
 */

import { spanMeetsHeight } from "../attack/cover.mjs";

const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];

/** Is `size` at least `steps` sizes above `than`? Unknown size: no. */
export function largerBy(size, than, steps=1) {
  const a = SIZES.indexOf(size), b = SIZES.indexOf(than);
  return (a >= 0) && (b >= 0) && (a - b >= steps);
}

/** The part of segment [p, q] inside the rectangle (edges included), as fractions `{t0, t1}`; null when it misses. Liang–Barsky. */
export function segmentRectTimes(p, q, rect) {
  const dx = q.x - p.x, dy = q.y - p.y;
  let t0 = 0, t1 = 1;
  for ( const [d, lo, hi, o] of [[dx, rect.x, rect.x + rect.width, p.x], [dy, rect.y, rect.y + rect.height, p.y]] ) {
    if ( d === 0 ) { if ( (o < lo) || (o > hi) ) return null; continue; }
    let a = (lo - o) / d, b = (hi - o) / d;
    if ( a > b ) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if ( t0 > t1 ) return null;
  }
  return { t0, t1 };
}

/** Le segment [p, q] traverse-t-il le rectangle (bords compris) ? Liang–Barsky. */
export function segmentCrossesRect(p, q, rect) {
  return segmentRectTimes(p, q, rect) !== null;
}

const center = rect => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/**
 * Does the observer see the bearer only through a creature at least one size larger than it? The line from one centre to the
 * other must cross the space of that creature.
 * @param {{x: number, y: number, width: number, height: number}} observer  the observer's space
 * @param {{rect: object, size: string}} hider                             the space and the size of whoever hides
 * @param {Array<{rect: object, size: string, bottom?: number, top?: number}>} bodies  the other standing creatures of the scene;
 *                                                                        with `bottom` / `top`, their height slice (feet, head)
 * @param {{from: number, to: number}|null} [heights]  §586: elevation of the line at the observer's eyes and at the hider's: a
 *                                                     body the line passes over or under does not screen (see
 *                                                     `spanMeetsHeight`, core/attack/cover.mjs).
 */
export function screenedByLarger(observer, hider, bodies, heights=null) {
  const from = center(observer), to = center(hider.rect);
  return (bodies ?? []).some(b => {
    if ( !largerBy(b.size, hider.size) ) return false;
    const span = segmentRectTimes(from, to, b.rect);
    return !!span && spanMeetsHeight(span.t0, span.t1, heights, b);
  });
}
