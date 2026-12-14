/**
 * Issue #416 / #380 (plan 2, step A): the area heights display square by square. While the key is held, each grid square whose centre
 * lies in an area's drawing shows two numbers: the top and the bottom of the area's true column at that centre, counted from the floor
 * of the level shown. Pure: the caller gives the squares, the inside test and the column (ui/area-cells-draw.mjs); the exact values
 * stay with the area's own tests, and this is the only place that rounds them.
 */

/** How many decimals a height shows in the scene's units: tenths of a metre, whole feet (any other unit). */
const TENTHS = new Set(["m"]);
export function heightDecimals(units) {
  return TENTHS.has(units) ? 1 : 0;
}

/** Rounded to the nearest at `decimals`, never "−0". */
export function roundHeight(value, decimals=0) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * The two numbers of one square: the column's top and bottom counted from `base`, rounded; an open end gives null. No column (the
 * drawing covers the square, the area does not take it there): null, drawn as a single faint dash.
 * @param {{bottom: number, top: number}|null} column  Scene units.
 * @param {number} [base=0]
 * @param {number} [decimals=0]
 * @returns {{top: number|null, bottom: number|null}|null}
 */
export function cellNumbers(column, base=0, decimals=0) {
  if ( !column ) return null;
  const end = v => (Number.isFinite(v) ? roundHeight(v - base, decimals) : null);
  return { top: end(column.top), bottom: end(column.bottom) };
}

/** The squares of a drawing `{ i, j, x, y }`: each offset of the range (both ends included) whose centre `inside` holds. */
export function cellsOf({ i0, j0, i1, j1 }, centreOf, inside) {
  const cells = [];
  for ( let i = i0; i <= i1; i++ ) {
    for ( let j = j0; j <= j1; j++ ) {
      const c = centreOf({ i, j });
      if ( inside(c) ) cells.push({ i, j, x: c.x, y: c.y });
    }
  }
  return cells;
}

/** Where each area's numbers sit in a shared square: alone, all of it; two, left and right halves; more, those two and a count. */
export function cellSlots(count) {
  if ( count <= 1 ) return { slots: [{ dx: 0, width: 1 }], more: 0 };
  return { slots: [{ dx: -0.25, width: 0.5 }, { dx: 0.25, width: 0.5 }], more: count - 2 };
}

/** The numbers show only when a square (`size` canvas pixels at `scale`) is at least this many screen pixels wide. */
export const MIN_CELL_PX = 48;
export function cellsReadable(size, scale) {
  return (size * scale) >= MIN_CELL_PX;
}

/** An area whose band is open on both ends and which has no true shape: its name label says it has no height limit. */
export function noHeightLimit(band, shaped) {
  return !shaped && !Number.isFinite(band?.bottom ?? NaN) && !Number.isFinite(band?.top ?? NaN);
}
