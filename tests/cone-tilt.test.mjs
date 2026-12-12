import { describe, it, expect } from "vitest";
import { withinCone, coneGap, coneTiltOf, coneDrawAngle, regionElevationFor } from "../module/scripts/core/movement/space.mjs";
import { coneLine, coneColumn } from "../module/scripts/core/areas/area-height.mjs";

// Issue #380, step 5 (draft rows AOE-V11 to AOE-V13): a Cone tilted toward a higher or lower aimed height, up to 60°, its drawing widened.
// Units: pixels, a 100-px square = 5 ft. Burning Hands: 15 ft = 300 px, the core's default opening 53.13°.
const ANGLE = 53.13;
const cone = (tilt=0) => ({ x: 0, y: 0, z: 0, rotation: 0, angle: ANGLE, length: 300, tilt });
const box = (x0, y0, z0, w=100, h=100) => ({ x0, x1: x0 + w, y0, y1: y0 + w, z0, z1: z0 + h });

describe("coneTiltOf (AOE-V11, AOE-V12)", () => {
  it("stays level when the aimed height is the point's (bare ground on the caster's own floor)", () => {
    expect(coneTiltOf(0, 10)).toEqual({ tilt: 0, held: false });
  });
  it("tilts up toward a higher point and down toward a lower one", () => {
    expect(coneTiltOf(10, 10).tilt).toBeCloseTo(45, 6);
    expect(coneTiltOf(-7.5, 7.5)).toEqual({ tilt: -45, held: false });
  });
  it("is held at 60° when aimed steeper, and says so", () => {
    expect(coneTiltOf(-20, 2.5)).toEqual({ tilt: -60, held: true });
    expect(coneTiltOf(30, 0)).toEqual({ tilt: 60, held: true });
  });
});

describe("withinCone, tilted (AOE-V12)", () => {
  it("a level Cone behaves exactly as before (no tilt field, or a zero one)", () => {
    const flyer = box(100, -50, 120);
    expect(withinCone({ ...cone(), tilt: undefined }, flyer)).toBe(withinCone(cone(0), flyer));
    expect(withinCone(cone(0), box(100, -50, 120))).toBe(false);
    expect(withinCone(cone(0), box(200, -50, -50))).toBe(true);
  });
  it("tilted down 45°, takes a creature in a pit ahead that the level Cone misses", () => {
    const inPit = box(100, -50, -250);
    expect(withinCone(cone(0), inPit)).toBe(false);
    expect(withinCone(cone(-45), inPit)).toBe(true);
  });
  it("tilted up, takes a flyer ahead and above, and spares a creature on the ground beside its path", () => {
    expect(withinCone(cone(53.13), box(100, -50, 150))).toBe(true);
    expect(withinCone(cone(53.13), box(100, 50, -50))).toBe(false);
  });
  it("held at 60° down, still takes a creature below within it", () => {
    expect(withinCone(cone(-60), box(0, -50, -250))).toBe(true);
  });
});

describe("coneDrawAngle (AOE-V13)", () => {
  it("is the Cone's own opening when level, wider when tilted, 126.87° at 60°", () => {
    expect(coneDrawAngle(ANGLE, 0)).toBe(ANGLE);
    expect(coneDrawAngle(ANGLE, 53.13)).toBeCloseTo(96.38, 1);
    expect(coneDrawAngle(ANGLE, -60)).toBeCloseTo(126.87, 1);
  });
  it("never leaves out a point of the true cone: every point inside it lies within the widened drawing", () => {
    for ( const tilt of [-60, -45, -20, 20, 45, 60] ) {
      const c = cone(tilt), half = coneDrawAngle(ANGLE, tilt) / 2;
      let checked = 0;
      for ( let x = -300; x <= 300; x += 15 ) for ( let y = -300; y <= 300; y += 15 ) for ( let z = -300; z <= 300; z += 15 ) {
        if ( coneGap(c, { x, y, z }) > 0 ) continue;
        checked++;
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(300 + 1e-6);
        if ( Math.hypot(x, y) > 1e-6 ) expect(Math.abs((Math.atan2(y, x) * 180) / Math.PI)).toBeLessThanOrEqual(half + 1e-6);
      }
      expect(checked).toBeGreaterThan(50);
    }
  });
});

describe("the band and the height label of a tilted Cone", () => {
  it("a level Cone keeps its band; a tilted one reaches as far as its tilt, never past its length", () => {
    expect(regionElevationFor({ type: "cone", size: 15 }, { elevation: 0, depth: 1 }, 5)).toEqual({ bottom: -5, top: 10 });
    expect(regionElevationFor({ type: "cone", size: 15, tilt: 0 }, { elevation: 0, depth: 1 }, 5)).toEqual({ bottom: -5, top: 10 });
    const down = regionElevationFor({ type: "cone", size: 15, tilt: -60, angle: ANGLE }, { elevation: 0, depth: 1 }, 5);
    expect(down).toEqual({ bottom: -12.5, top: 17.5 });
  });
  it("the label's far disc follows the tilt", () => {
    expect(coneLine({ point: 2.5, length: 15, angle: ANGLE }).data).toEqual({ point: 2.5, bottom: -5, top: 10 });
    const down = coneLine({ point: 2.5, length: 15, angle: ANGLE, tilt: -45 }).data;
    expect(down.point).toBe(2.5);
    expect(down.top).toBeLessThan(0);
  });
  it("the column under a point is the true tilted cone's, null where it reaches nothing", () => {
    const c = cone(-45);
    const column = coneColumn(c, { x: 150, y: 0 });
    for ( const z of [column.bottom + 0.5, column.top - 0.5] ) expect(coneGap(c, { x: 150, y: 0, z })).toBeLessThanOrEqual(0);
    for ( const z of [column.bottom - 1, column.top + 1] ) expect(coneGap(c, { x: 150, y: 0, z })).toBeGreaterThan(0);
    expect(coneColumn(c, { x: -50, y: 0 })).toBeNull();
  });
});
