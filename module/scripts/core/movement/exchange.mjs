/**
 * Where two creatures stand after they exchange their places (the Help swap, the teleport swap). Pure: no Foundry.
 *
 * Two creatures of the same size simply take each other's top-left corner. Of different sizes, that would leave the smaller inside the larger (a
 * Medium at (5,5) and a Large at (6,5): the Medium would land on (6,5), inside the Large's new footprint). So, axis by axis, the outer edges of the
 * pair stay where they were: the creature that stood at the far end takes the near end and the other takes the far end, the gap between them kept.
 * Medium (5,5) and Large (6,5) become Large (5,5) and Medium (7,5); on a diagonal, both axes do it.
 */

/** One axis. `a` and `b` are `[start, length]`; rends the new starts `[a, b]`. */
function exchangeAxis([startA, lengthA], [startB, lengthB]) {
  if ( (lengthA === lengthB) || (startA === startB) ) return [startB, startA];   // same size: plain exchange; same start: nothing to resolve
  const farA = startA > startB;   // a stands at the far end of the pair
  const [low, high] = farA ? [[startB, lengthB], [startA, lengthA]] : [[startA, lengthA], [startB, lengthB]];
  const end = Math.max(low[0] + low[1], high[0] + high[1]);
  // The one that stood at the low end goes to the high end (its far edge on the pair's far edge); the other takes the low end.
  const lowNew = end - low[1], highNew = low[0];
  return farA ? [highNew, lowNew] : [lowNew, highNew];
}

/**
 * @param {{x: number, y: number, w: number, h: number}} a  Top-left corner and size (pixels) of the first creature.
 * @param {{x: number, y: number, w: number, h: number}} b  The second.
 * @returns {{a: {x: number, y: number}, b: {x: number, y: number}}}  Where each one's top-left corner goes.
 */
export function exchangeSpots(a, b) {
  const [ax, bx] = exchangeAxis([a.x, a.w], [b.x, b.w]);
  const [ay, by] = exchangeAxis([a.y, a.h], [b.y, b.h]);
  return { a: { x: ax, y: ay }, b: { x: bx, y: by } };
}
