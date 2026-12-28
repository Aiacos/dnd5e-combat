import { describe, it, expect } from "vitest";
import { UNFOLD_DEFAULTS, unfoldChoice, unfoldHolds, unfoldKey, unfoldMoved, unfoldPick, unfoldSlots } from "../module/scripts/core/table/stack-unfold.mjs";

/** Dynamic stack (setting `stackUnfold`): the geometry of the dynamic stack. */
const GRID = 100;
const pile = n => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, x: 500, y: 500, w: GRID, h: GRID }));
const flat = { ...UNFOLD_DEFAULTS, grow: 0, lean: 0 };

describe("dynamic stack: where the chips rest", () => {
  it("the bottom stays on its spot, each next one a step higher, seen at an angle", () => {
    const slots = unfoldSlots(pile(3), { grid: GRID }, flat);
    expect(slots.map(s => s.y)).toEqual([500, 455, 410]);
    expect(slots.every(s => (s.x === 500) && (s.w === GRID) && (s.h === GRID * flat.tilt))).toBe(true);
    expect(slots.map(s => s.id)).toEqual(["t0", "t1", "t2"]);
  });
  it("a chip grows a little going up, and may lean", () => {
    const slots = unfoldSlots(pile(3), { grid: GRID }, { ...flat, grow: 0.1, lean: 0.2 });
    expect(slots.map(s => Math.round(s.w))).toEqual([100, 110, 120]);
    expect(slots.map(s => s.x)).toEqual([500, 520, 540]);
  });
  it("zoomed out, the step keeps its size on screen", () => {
    const slots = unfoldSlots(pile(2), { grid: GRID, zoom: 0.25 }, flat);
    expect(slots[0].y - slots[1].y).toBe(flat.minStepPx / 0.25);
  });
  it("near the top of the window the whole column slides down", () => {
    const free = unfoldSlots(pile(3), { grid: GRID }, flat);
    const top = Math.min(...free.map(s => s.y - (s.h / 2))) - (flat.detach * GRID);
    const held = unfoldSlots(pile(3), { grid: GRID, ceiling: top + 60 }, flat);
    expect(held.map((s, i) => s.y - free[i].y)).toEqual([60, 60, 60]);
  });
  it("a larger chip over a smaller one is raised further: the one below keeps a full step of its face", () => {
    const mixed = [{ id: "small", x: 500, y: 500, w: GRID, h: GRID }, { id: "big", x: 500, y: 500, w: 2 * GRID, h: 2 * GRID }, { id: "top", x: 500, y: 500, w: GRID, h: GRID }];
    const [small, big, top] = unfoldSlots(mixed, { grid: GRID }, flat);
    const step = flat.step * GRID, bottom = s => s.y + (s.h / 2);
    expect(bottom(small) - bottom(big)).toBeCloseTo(step);
    expect(small.y - big.y).toBeCloseTo(step + ((big.h - small.h) / 2));
    // A smaller chip over a larger one: the plain step, the larger one shows more than a step by itself.
    expect(big.y - top.y).toBeCloseTo(step);
    expect(bottom(big) - bottom(top)).toBeGreaterThan(step);
    // The chip under the pointer in the small one's band is the small one.
    expect(unfoldPick([small, big, top], { x: 500, y: bottom(small) - (step / 2) })).toBe(0);
  });
  it("an empty pile has no chip", () => {
    expect(unfoldSlots([], { grid: GRID })).toEqual([]);
  });
});

describe("dynamic stack: the chip under the pointer", () => {
  const slots = unfoldSlots(pile(3), { grid: GRID }, flat);
  it("each chip keeps a band of its own; the one drawn on top wins where two overlap", () => {
    expect(unfoldPick(slots, { x: 500, y: 525 })).toBe(0);
    expect(unfoldPick(slots, { x: 500, y: 480 })).toBe(1);
    expect(unfoldPick(slots, { x: 500, y: 410 })).toBe(2);
    expect(unfoldPick(slots, { x: 500, y: 300 })).toBe(-1);
    expect(unfoldPick(slots, { x: 700, y: 455 })).toBe(-1);
  });
  it("the edge under a face is the chip too", () => {
    expect(unfoldPick(slots, { x: 500, y: 536 })).toBe(-1);
    expect(unfoldPick(slots, { x: 500, y: 536 }, 9)).toBe(0);
  });
  it("the pile holds a little around its chips, not further", () => {
    expect(unfoldHolds(slots, { x: 565, y: 455 })).toBe(false);
    expect(unfoldHolds(slots, { x: 565, y: 455 }, { pad: 20 })).toBe(true);
    expect(unfoldHolds(slots, { x: 700, y: 455 }, { pad: 20 })).toBe(false);
  });
});

describe("dynamic stack: what a click is about", () => {
  it("the top one stays picked until the pointer moves", () => {
    expect(unfoldChoice({ picked: 2, under: 1, moved: false })).toBe(2);
    expect(unfoldChoice({ picked: 2, under: 1, moved: true })).toBe(1);
    expect(unfoldChoice({ picked: 2, under: 1, moved: false, keepTop: false })).toBe(1);
  });
  it("off a chip, the last one stays", () => {
    expect(unfoldChoice({ picked: 1, under: -1, moved: true })).toBe(1);
  });
  it("a few pixels are no move", () => {
    expect(unfoldMoved({ x: 10, y: 10 }, { x: 12, y: 12 }, 4)).toBe(false);
    expect(unfoldMoved({ x: 10, y: 10 }, { x: 16, y: 10 }, 4)).toBe(true);
    expect(unfoldMoved(null, { x: 16, y: 10 }, 4)).toBe(true);
  });
  it("a pile is told by its elements, in order", () => {
    expect(unfoldKey(["a", "b"])).not.toBe(unfoldKey(["b", "a"]));
  });
});
