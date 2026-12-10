/**
 * §400, lot 3: where the arcing floating texts of one token go, so that several in the air at once never sit on each other (Discord
 * report 2026-11-30: a crossbow dealing three damage types drew its numbers on top of each other). Pure functions, no Foundry.
 *
 * Before: each arc picked a side by alternating left / right and a random spread, from the same starting point — the 1st and the 3rd
 * number of a hit took nearly the same path 0.3 s apart, and two numbers of opposite sides started on the same spot.
 * Now: an arc takes a slot — a side and a lane on that side — among the arcs still in the air on its token (`arcSlot`); its path
 * (`arcPath`) starts beside the token's centre line on its side, one lane higher per lane, and fans out further per lane.
 */

/** How far apart two lanes of the same side start, in text heights. */
export const ARC_LANE_GAP = 1.45;

/**
 * The slot of a new arc on a token: the side with fewer arcs in the air (on a tie, the side opposite the last one), and the lowest
 * lane free on that side.
 * @param {Array<{side: number, lane: number}>} taken   The arcs still in the air on this token.
 * @param {number} [last=1]                               The side of the last arc started on this token (±1).
 * @returns {{side: number, lane: number}}
 */
export function arcSlot(taken=[], last=1) {
  const count = side => taken.filter(t => t.side === side).length;
  const left = count(-1);
  const right = count(1);
  const side = (left < right) ? -1 : (right < left) ? 1 : -(Math.sign(last) || 1);
  let lane = 0;
  while ( taken.some(t => (t.side === side) && (t.lane === lane)) ) lane++;
  return { side, lane };
}

/**
 * The path of an arc in its slot, in canvas pixels, for `floatOffset(p, "arc", path)` plus a starting offset (`dx0`, `dy0`).
 * @param {{side: number, lane: number}} slot
 * @param {object} size
 * @param {number} size.grid      Grid size (px).
 * @param {number} [size.spread=1]  The theme's spread, in grid squares.
 * @param {number} size.width     The text's width on the canvas (px).
 * @param {number} size.height    The tallest text in the air on that side, this one included (px).
 * @returns {{side: number, spread: number, rise: number, drop: number, dx0: number, dy0: number}}
 */
export function arcPath({ side, lane }, { grid, spread=1, width, height }) {
  return {
    side,
    spread: spread * grid * (0.8 + (0.3 * lane)),
    rise: grid * 0.6,
    drop: grid * 0.35,
    dx0: side * ((width * 0.7) + (height * 0.1)),
    dy0: -lane * height * ARC_LANE_GAP
  };
}
