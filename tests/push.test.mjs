import { describe, it, expect } from "vitest";
import { pushDirection, freePushPath } from "../module/scripts/core/movement/movement.mjs";

describe("direction of a push (Shove)", () => {
  it("straight ahead: the direction from the source to the target", () => {
    expect(pushDirection({ x: 0, y: 0 }, { x: 100, y: 0 })).toEqual({ di: 0, dj: 1 });
    expect(pushDirection({ x: 0, y: 0 }, { x: -100, y: 0 })).toEqual({ di: 0, dj: -1 });
    expect(pushDirection({ x: 0, y: 0 }, { x: 0, y: 100 })).toEqual({ di: 1, dj: 0 });
    expect(pushDirection({ x: 0, y: 0 }, { x: 0, y: -100 })).toEqual({ di: -1, dj: 0 });
  });
  it("diagonally", () => {
    expect(pushDirection({ x: 0, y: 0 }, { x: 100, y: 100 })).toEqual({ di: 1, dj: 1 });
    expect(pushDirection({ x: 0, y: 0 }, { x: -100, y: 100 })).toEqual({ di: 1, dj: -1 });
  });
  it("rounded to the nearest direction (large token offset)", () => {
    expect(pushDirection({ x: 0, y: 0 }, { x: 300, y: 50 })).toEqual({ di: 0, dj: 1 });
    expect(pushDirection({ x: 0, y: 0 }, { x: 300, y: 250 })).toEqual({ di: 1, dj: 1 });
  });
  it("on the same spot: no direction", () => {
    expect(pushDirection({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(null);
  });
});

import { dragMultiplier, dragAllowance } from "../module/scripts/core/movement/movement.mjs";

describe("grappler dragging its victim (Grappled, \"Movable\")", () => {
  it("cost doubled, except for a Tiny victim or one at least two sizes smaller", () => {
    expect(dragMultiplier(2, [2])).toBe(2);   // M drags M
    expect(dragMultiplier(2, [1])).toBe(2);   // M drags S: one size step
    expect(dragMultiplier(3, [1])).toBe(1);   // L drags S: two size steps
    expect(dragMultiplier(2, [0])).toBe(1);   // Tiny
    expect(dragMultiplier(2, [])).toBe(1);    // nobody
    expect(dragMultiplier(3, [1, 3])).toBe(2); // one heavy victim is enough
  });
  it("what remains to travel counts double", () => {
    expect(dragAllowance(30, 10, 2)).toBe(20);   // 20 ft remaining → 10 ft while dragging
    expect(dragAllowance(30, 10, 1)).toBe(30);
    expect(dragAllowance(Infinity, 0, 2)).toBe(Infinity);
    expect(dragAllowance(30, 40, 2)).toBe(40);   // already beyond: nothing more
  });
});

describe("freePushPath (forced move on a scene without a grid)", () => {
  it("pushes along the line from the author through the target, any angle, by the whole distance", () => {
    const path = freePushPath({ origin: { x: 0, y: 0 }, center: { x: 300, y: 400 }, distance: 200, step: 25 });
    expect(path).toHaveLength(8);
    const end = path.at(-1);
    expect(end.d).toBe(200);
    expect(end.x).toBeCloseTo(300 + 120);
    expect(end.y).toBeCloseTo(400 + 160);
  });

  it("cuts the path in steps no longer than `step`, the last one shorter", () => {
    const path = freePushPath({ origin: { x: 0, y: 0 }, center: { x: 100, y: 0 }, distance: 60, step: 25 });
    expect(path.map(p => p.d)).toEqual([25, 50, 60]);
  });

  it("pulls towards the origin, stopping `stopBefore` pixels short of it", () => {
    const path = freePushPath({ origin: { x: 0, y: 0 }, center: { x: 500, y: 0 }, distance: 1000, step: 100, towards: true, stopBefore: 100 });
    expect(path.at(-1)).toMatchObject({ x: 100, y: 0, d: 400 });
  });

  it("follows an imposed direction (random move), whatever the origin", () => {
    const path = freePushPath({ origin: { x: 0, y: 0 }, center: { x: 100, y: 100 }, distance: 100, step: 100, direction: { di: -1, dj: 0 } });
    expect(path).toEqual([{ x: 100, y: 0, d: 100 }]);
  });

  it("has no direction when author and target share a centre, or nothing to travel", () => {
    expect(freePushPath({ origin: { x: 5, y: 5 }, center: { x: 5, y: 5 }, distance: 100, step: 25 })).toEqual([]);
    expect(freePushPath({ origin: { x: 0, y: 0 }, center: { x: 5, y: 5 }, distance: 0, step: 25 })).toEqual([]);
  });
});
