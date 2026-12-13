/**
 * Issue #416 / #380 (plan 2, step A): the numbers of the area heights display, square by square (ui/area-heights.mjs draws the rest).
 * Each grid square whose centre lies in an area's drawing — the squares the core's "coverage" highlight shows — gets the top of the
 * area's true column at that centre, with the bottom right under it, both stacked on the square's centre so a pair never reads
 * across two squares; counted from the floor of the level shown and rounded (core/areas/area-cells.mjs). A square the drawing covers
 * but the area does not take gets a faint dash. White text with a dark outline whatever the area's colour; where several areas share
 * a square, each takes a half (then a count), and a small bar in the area's colour under its pair says which area it is. Squares come
 * from the grid's own offsets (`getOffsetRange`, `getCenterPoint`).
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

/** The squares' text style: about a fifth of a square high, white, dark outline. */
function cellStyle(size) {
  return foundry.canvas.containers.PreciseText.getTextStyle({ fill: 0xffffff, stroke: 0x000000, strokeThickness: Math.max(3, size / 30),
    fontSize: Math.max(10, size * 0.22), align: "center", lineHeight: Math.max(10, size * 0.22) });
}

/** Draws the squares of every labelled area `{ cells, color, hidden }` into `root`. */
export function drawCells(root, areas) {
  const { PreciseText } = foundry.canvas.containers;
  const size = canvas.dimensions.size;
  const style = cellStyle(size);
  const bySquare = Map.groupBy(areas.flatMap(area => area.cells.map(cell => ({ area, cell }))), ({ cell }) => `${cell.i},${cell.j}`);
  const add = (text, x, y, alpha) => {
    const t = root.addChild(new PreciseText(text, style));
    t.anchor.set(0.5, 0.5);
    t.position.set(x, y);
    t.alpha = alpha;
    return t;
  };
  for ( const list of bySquare.values() ) {
    const { slots, more } = cellSlots(list.length);
    slots.forEach((slot, n) => {
      const { area, cell } = list[n];
      const x = cell.x + (slot.dx * size);
      const alpha = area.hidden ? 0.5 : 1;
      const pair = cell.none ? "–" : [cell.top, cell.bottom].filter(t => t !== null).join("\n");
      const text = add(pair, x, cell.y, cell.none ? alpha * 0.5 : alpha);
      if ( list.length < 2 ) return;
      const bar = root.addChild(new PIXI.Graphics());
      bar.lineStyle(Math.max(1, size / 70), 0x000000).beginFill(area.color ?? 0xffffff)
        .drawRect(x - (size * 0.12), cell.y + (text.height / 2) + (size * 0.02), size * 0.24, size * 0.05).endFill();
      bar.alpha = alpha;
    });
    if ( more ) add(`+${more}`, list[0].cell.x, list[0].cell.y + (size * 0.36), 1);
  }
}
