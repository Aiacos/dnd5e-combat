import { describe, it, expect } from "vitest";
import { heightDecimals, roundHeight, cellNumbers, cellsOf, cellSlots, cellsReadable, noHeightLimit, MIN_CELL_PX }
  from "../module/scripts/core/areas/area-cells.mjs";
import { sphereColumn, emanationColumn, lineColumn } from "../module/scripts/core/areas/area-height.mjs";
import { withinSphere, withinLine } from "../module/scripts/core/movement/space.mjs";

/** A square grid of side 1: offset (i, j) has its centre at (i + ½, j + ½). */
const centre = ({ i, j }) => ({ x: i + 0.5, y: j + 0.5 });
const point = (x, y, z) => ({ x0: x, x1: x, y0: y, y1: y, z0: z, z1: z });

describe("area heights by square — which squares (issue #416, plan 2)", () => {
  it("a Fireball of 4 squares' radius centred on a grid corner holds the 52 squares whose centre is inside it", () => {
    const cells = cellsOf({ i0: -4, j0: -4, i1: 3, j1: 3 }, centre, p => ((p.x ** 2) + (p.y ** 2)) <= 16);
    expect(cells.length).toBe(52);
    expect(cells.some(c => (c.i === 3) && (c.j === 1))).toBe(true);
    expect(cells.some(c => (c.i === 3) && (c.j === 2))).toBe(false);
  });
  it("a level Line 20 squares long and 1 wide holds one row of 20 squares", () => {
    const cells = cellsOf({ i0: -1, j0: -1, i1: 21, j1: 1 }, centre, p => (p.x >= 0) && (p.x <= 20) && (p.y >= 0) && (p.y <= 1));
    expect(cells.length).toBe(20);
    expect(cells.every(c => c.j === 0)).toBe(true);
  });
  it("a tilted Line has a column over every square of its drawing (its shadow), rising along it", () => {
    // Up 45°, from (0, 0.5) at height 0, 10 long, 1 wide: its shadow is about 7 squares long.
    const line = { x: 0, y: 0.5, z: 0, rotation: 0, length: 10, width: 1, tilt: 45 };
    const cells = cellsOf({ i0: 0, j0: 0, i1: 6, j1: 0 }, centre, () => true);
    const tops = cells.map(c => lineColumn(line, c)?.top);
    expect(tops.every(Number.isFinite)).toBe(true);
    expect(tops.every((t, n) => (n === 0) || (t > tops[n - 1]))).toBe(true);
  });
});

describe("area heights by square — the numbers (issue #416, plan 2)", () => {
  it("each square shows the rounded column: 15 ft from a Fireball's centre, +13 and −13 (13.23 exact)", () => {
    const ball = { x: 0, y: 0, z: 0, radius: 20 };
    const column = sphereColumn(ball, { x: 15, y: 0 });
    expect(cellNumbers(column, 0, 0)).toEqual({ top: 13, bottom: -13 });
    // The area's own test: a point just under the exact top is taken, just above is not.
    expect(withinSphere(ball, point(15, 0, column.top - 0.01))).toBe(true);
    expect(withinSphere(ball, point(15, 0, column.top + 0.01))).toBe(false);
  });
  it("a tilted Line's square: taken just under its top, not just above", () => {
    const line = { x: 0, y: 0.5, z: 0, rotation: 0, length: 10, width: 1, tilt: 45 };
    const column = lineColumn(line, { x: 3.5, y: 0.5 });
    expect(withinLine(line, point(3.5, 0.5, column.top - 0.01))).toBe(true);
    expect(withinLine(line, point(3.5, 0.5, column.top + 0.01))).toBe(false);
  });
  it("heights are counted from the floor of the level shown", () => {
    expect(cellNumbers({ bottom: 25, top: 47.4 }, 30, 0)).toEqual({ top: 17, bottom: -5 });
  });
  it("an open end gives no number; a square with no column gives none at all (the dash)", () => {
    expect(cellNumbers({ bottom: 0, top: Infinity })).toEqual({ top: null, bottom: 0 });
    expect(cellNumbers(null)).toBe(null);
    // An Emanation's drawing corner past its reach: around a 1×1 space, size 3, the corner square at (−2.5, −2.5).
    expect(emanationColumn({ x0: 0, y0: 0, x1: 1, y1: 1, z0: 0, z1: 1 }, 3, { x: -2.5, y: -2.5 })).toBe(null);
  });
});

describe("area heights by square — rounding (issue #416, plan 2)", () => {
  it("feet to the nearest whole foot, metres to the nearest tenth", () => {
    expect(heightDecimals("ft")).toBe(0);
    expect(heightDecimals("m")).toBe(1);
    expect(roundHeight(13.29, 0)).toBe(13);
    expect(roundHeight(13.5, 0)).toBe(14);
    expect(roundHeight(4.04, 1)).toBe(4);
    expect(roundHeight(1.26, 1)).toBe(1.3);
  });
  it("never writes −0", () => {
    expect(Object.is(roundHeight(-0.2, 0), 0)).toBe(true);
    expect(cellNumbers({ bottom: -0.3, top: 0.2 })).toEqual({ top: 0, bottom: 0 });
  });
});

describe("area heights by square — layout and zoom (issue #416, plan 2)", () => {
  it("alone an area fills the square; two share it left and right; more show the first two and a count", () => {
    expect(cellSlots(1)).toEqual({ slots: [{ dx: 0, width: 1 }], more: 0 });
    expect(cellSlots(2).slots.map(s => s.dx)).toEqual([-0.25, 0.25]);
    expect(cellSlots(4)).toEqual({ slots: [{ dx: -0.25, width: 0.5 }, { dx: 0.25, width: 0.5 }], more: 2 });
  });
  it(`the numbers hide under ${MIN_CELL_PX} screen pixels per square`, () => {
    expect(cellsReadable(100, 0.5)).toBe(true);
    expect(cellsReadable(100, 0.4)).toBe(false);
  });
  it("an area with an open band and no true shape says once that it has no height limit", () => {
    expect(noHeightLimit({ bottom: -Infinity, top: Infinity }, false)).toBe(true);
    expect(noHeightLimit({ bottom: null, top: null }, false)).toBe(true);
    expect(noHeightLimit({ bottom: 0, top: Infinity }, false)).toBe(false);
    expect(noHeightLimit({ bottom: null, top: null }, true)).toBe(false);
  });
});
