import { describe, it, expect } from "vitest";
import { withinCone, regionElevationFor } from "../module/scripts/core/movement/space.mjs";

// Issue #380, step 1 (draft rows AOE-45, AOE-V01, AOE-V02): a true Cone, aimed level.
// Units: pixels everywhere, a 100-px square = 5 ft. Burning Hands: 15 ft = 300 px. The rule's cone is as wide as it is far, so its
// full angle is 2 × atan(1/2) (the core's default cone angle); the test computes it instead of copying a number.
const ANGLE = 2 * Math.atan(0.5) * (180 / Math.PI);
// The point on the ground caster's mid-height (2.5 ft = 50 px), aimed to the right (rotation 0).
const hands = { x: 0, y: 0, z: 50, rotation: 0, angle: ANGLE, length: 300 };
// A Medium creature: one square wide, one square high; (x, y) its corner, z its feet. Centred on the axis when y = -50.
const body = (x, y, z, size=100) => ({ x0: x, x1: x + size, y0: y, y1: y + size, z0: z, z1: z + size });

describe("withinCone — a true cone, not a flat band (issue #380)", () => {
  it("a creature on the ground on the cone's axis is in it", () => {
    expect(withinCone(hands, body(100, -50, 0))).toBe(true);
  });
  it("a creature whose space starts at the cone's point and goes forward is in it", () => {
    expect(withinCone(hands, body(0, -50, 0))).toBe(true);
  });
  it("opposite: a creature wholly behind the point is not", () => {
    expect(withinCone(hands, body(-110, -50, 0))).toBe(false);
  });
  it("a creature at the far end is in it; just past the end it is not", () => {
    expect(withinCone(hands, body(250, -50, 0))).toBe(true);
    expect(withinCone(hands, body(310, -50, 0))).toBe(false);
  });
  it("just outside the side it is not; overlapping the side it is", () => {
    // 10 ft from the point the cone is 5 ft wide on each side of its axis (100 px).
    expect(withinCone(hands, body(100, 110, 0))).toBe(false);
    expect(withinCone(hands, body(100, 90, 0))).toBe(true);
  });
  it("6 ft up next to the caster, above the cone near its point: not in it", () => {
    expect(withinCone(hands, body(0, -50, 120))).toBe(false);
  });
  it("the same height at the far end, where the cone is wider: in it", () => {
    expect(withinCone(hands, body(200, -50, 120))).toBe(true);
  });
  it("below the cone near its point (a flying caster above a creature on the ground): not in it", () => {
    expect(withinCone({ ...hands, z: 290 }, body(0, -50, 0))).toBe(false);
  });
  it("a Large creature partly inside the cone is in it, though its centre is outside", () => {
    expect(withinCone(hands, body(150, 90, 0, 200))).toBe(true);
  });
  it("the cone follows its direction: aimed down the map (rotation 90)", () => {
    const down = { ...hands, rotation: 90 };
    expect(withinCone(down, body(-50, 100, 0))).toBe(true);
    expect(withinCone(down, body(100, -50, 0))).toBe(false);
  });
  it("a narrower cone (its angle comes from the shape) spares what a wider one takes", () => {
    expect(withinCone({ ...hands, angle: 20 }, body(100, 90, 0))).toBe(false);
  });
});

describe("regionElevationFor — the Cone's band is centred on the caster's mid-height (issue #380)", () => {
  it("a caster on the ground: half the cone's length above and below 2.5 ft", () => {
    expect(regionElevationFor({ type: "cone", size: 15 }, { elevation: 0, depth: 1 }, 5)).toEqual({ bottom: -5, top: 10 });
  });
  it("a Large caster 10 ft up: around 15 ft", () => {
    expect(regionElevationFor({ type: "cone", size: 15 }, { elevation: 10, depth: 2 }, 5)).toEqual({ bottom: 7.5, top: 22.5 });
  });
});
