/**
 * Issue #416 / #380 (plan 2, step A): the numbers of the area heights display, square by square (ui/area-heights.mjs draws the rest).
 * Each grid square whose centre lies in an area's drawing — the squares the core's "coverage" highlight shows — gets the top of the
 * area's true column at that centre on its top edge and the bottom on its bottom edge, counted from the floor of the level shown and
 * rounded (core/areas/area-cells.mjs); a square the drawing covers but the area does not take gets a faint dash. Squares come from the
 * grid's own offsets (`getOffsetRange`, `getCenterPoint`). Several areas on one square share it: left and right halves, then a count.
 */

import { cellNumbers, cellsOf, cellSlots, heightDecimals } from "../core/areas/area-cells.mjs";

/** A height as a square shows it: signed, no unit, whole feet or tenths of a metre in the user's language. */
export function formatCellHeight(value, decimals) {
  return value.toLocaleString(game.i18n.lang, { signDisplay: "exceptZero", maximumFractionDigits: decimals });
}

/**
 * The squares of one area: `{ i, j, x, y, top, bottom }` (texts, null for an open end), `none: true` where the area takes nothing.
 * `columnAt` gives the column at a point in scene units; `base` is the floor of the level shown.
 */
export function regionCells(region, columnAt, base) {
  const grid = canvas.grid;
  const decimals = heightDecimals(canvas.scene.grid.units);
  const [i0, j0, i1, j1] = grid.getOffsetRange(region.bounds);
  const tree = region.document.polygonTree;
  const cells = cellsOf({ i0, j0, i1: i1 - 1, j1: j1 - 1 }, offset => grid.getCenterPoint(offset), p => !!tree?.testPoint?.(p));
  return cells.map(cell => {
    const numbers = cellNumbers(columnAt(cell), base, decimals);
    if ( !numbers ) return { ...cell, none: true, top: null, bottom: null };
    const text = v => ((v === null) ? null : formatCellHeight(v, decimals));
    return { ...cell, none: false, top: text(numbers.top), bottom: text(numbers.bottom) };
  });
}

/** The squares' text style: a fifth of a square high, in the area's colour, dark outline. */
function cellStyle(size, color) {
  return foundry.canvas.containers.PreciseText.getTextStyle({ fill: color, stroke: 0x000000, strokeThickness: Math.max(2, size / 40),
    fontSize: Math.max(10, size * 0.22), align: "center" });
}

/** Draws the squares of every labelled area `{ cells, color, hidden }` into `root`. */
export function drawCells(root, areas) {
  const { PreciseText } = foundry.canvas.containers;
  const size = canvas.dimensions.size;
  const bySquare = Map.groupBy(areas.flatMap(area => area.cells.map(cell => ({ area, cell }))), ({ cell }) => `${cell.i},${cell.j}`);
  const add = (text, style, x, y, anchorY, alpha) => {
    const t = new PreciseText(text, style);
    t.anchor.set(0.5, anchorY);
    t.position.set(x, y);
    t.alpha = alpha;
    root.addChild(t);
  };
  const pad = size * 0.04;
  for ( const list of bySquare.values() ) {
    const { slots, more } = cellSlots(list.length);
    slots.forEach((slot, n) => {
      const { area, cell } = list[n];
      const style = cellStyle(size, area.color);
      const x = cell.x + (slot.dx * size);
      const alpha = area.hidden ? 0.5 : 1;
      if ( cell.none ) return add("–", style, x, cell.y, 0.5, alpha * 0.5);
      if ( cell.top !== null ) add(cell.top, style, x, cell.y - (size / 2) + pad, 0, alpha);
      if ( cell.bottom !== null ) add(cell.bottom, style, x, cell.y + (size / 2) - pad, 1, alpha);
    });
    if ( more ) add(`+${more}`, cellStyle(size, 0xffffff), list[0].cell.x, list[0].cell.y, 0.5, 1);
  }
}
