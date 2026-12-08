/**
 * Discrétion naturelle (Halfelin, SRD 5.2) : « vous pouvez prendre l'action Se cacher même quand vous n'êtes masqué que par une
 * créature d'au moins une taille de plus que vous ». Le moteur demande, pour se cacher, qu'aucun ennemi ne vous voie ; une créature ne
 * coupe pas la vue. Pour le porteur de ce trait, un ennemi dont la ligne de vue passe par l'espace d'une telle créature ne compte
 * plus. Fonctions pures : des points et des rectangles en pixels.
 */

import { spanMeetsHeight } from "../attack/cover.mjs";

const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];

/** `size` est-elle d'au moins `steps` tailles au-dessus de `than` ? Taille inconnue : non. */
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
 * L'observateur ne voit-il le porteur qu'à travers une créature d'au moins une taille de plus que lui ? La ligne d'un centre à l'autre
 * doit traverser l'espace de cette créature.
 * @param {{x: number, y: number, width: number, height: number}} observer  l'espace de l'observateur
 * @param {{rect: object, size: string}} hider                             l'espace et la taille de qui se cache
 * @param {Array<{rect: object, size: string, bottom?: number, top?: number}>} bodies  les autres créatures debout de la scène ; with
 *                                                                        `bottom` / `top`, their height slice (feet, head)
 * @param {{from: number, to: number}|null} [heights]  §586: elevation of the line at the observer's eyes and at the hider's: a body the line
 *                                                     passes over or under does not screen (see `spanMeetsHeight`, core/attack/cover.mjs).
 */
export function screenedByLarger(observer, hider, bodies, heights=null) {
  const from = center(observer), to = center(hider.rect);
  return (bodies ?? []).some(b => {
    if ( !largerBy(b.size, hider.size) ) return false;
    const span = segmentRectTimes(from, to, b.rect);
    return !!span && spanMeetsHeight(span.t0, span.t1, heights, b);
  });
}
