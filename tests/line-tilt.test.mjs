import { describe, it, expect } from "vitest";
import { areaTiltOf, lineDrawOf, lineStartOf, withinLine, regionElevationFor, levelLineTakes } from "../module/scripts/core/movement/space.mjs";

// Issue #380 step 8b: the Line tilted by the mouse. Its tilt (`areaTiltOf`), its flat drawing — the shadow of its true box on the map
// (`lineDrawOf`) — and the way back to its true start (`lineStartOf`). Pixels: a 100-px square = 5 ft.
const px = 20;
const line = (tilt, rotation=0) => ({ x: 100, y: 50, rotation, length: 100 * px, width: 5 * px, tilt });

/** The eight corners of a Line's true box, on the map (x, y) and in height (z, from its start). */
function corners({ x, y, rotation, length, width, tilt }) {
  const r = (rotation * Math.PI) / 180, t = (tilt * Math.PI) / 180;
  const u = [Math.cos(t) * Math.cos(r), Math.cos(t) * Math.sin(r), Math.sin(t)];
  const across = [-Math.sin(r), Math.cos(r), 0];
  const up = [-Math.sin(t) * Math.cos(r), -Math.sin(t) * Math.sin(r), Math.cos(t)];
  const out = [];
  for ( const s of [0, length] ) for ( const a of [-width / 2, width / 2] ) for ( const b of [-width / 2, width / 2] ) {
    out.push([0, 1, 2].map(i => (s * u[i]) + (a * across[i]) + (b * up[i])).map((v, i) => v + [x, y, 0][i]));
  }
  return out;
}

/** Where a map point falls along and across a drawn Line. */
const inDrawn = (drawn, rotation, width, [px0, py0]) => {
  const r = (rotation * Math.PI) / 180;
  const dx = px0 - drawn.x, dy = py0 - drawn.y;
  return { along: (dx * Math.cos(r)) + (dy * Math.sin(r)), across: (-dx * Math.sin(r)) + (dy * Math.cos(r)) };
};

describe("the tilt of an aimed area by its shape (issue #380 step 8b)", () => {
  it("a Line aimed at a token above tilts toward its middle, as a Cone does", () => {
    expect(areaTiltOf("line", 10, 10)).toEqual({ tilt: 45, held: false });
    expect(areaTiltOf("line", 10, 10)).toEqual(areaTiltOf("cone", 10, 10));
  });
  it("a Line is never held: straight down from a flyer, it points straight down", () => {
    expect(areaTiltOf("line", -30, 0)).toEqual({ tilt: -90, held: false });
    expect(areaTiltOf("cone", -30, 0)).toEqual({ tilt: -60, held: true });
  });
  it("a Cube aimed at a token above stays level (AOE-194)", () => {
    expect(areaTiltOf("cube", 10, 10)).toEqual({ tilt: 0, held: false });
    expect(areaTiltOf("cube", -10, 2.5)).toEqual({ tilt: 0, held: false });
  });
});

describe("a tilted Line's drawing holds its true Line, and no more (issue #380 step 8b)", () => {
  it("level: the drawing is the Line itself", () => {
    expect(lineDrawOf(line(0))).toEqual({ x: 100, y: 50, length: 2000 });
    expect(lineStartOf({ ...line(0), x: 100, y: 50 })).toEqual({ x: 100, y: 50 });
  });
  it("tilted 30° up: shorter (cos 30°), starting half its width times sin 30° behind its start", () => {
    const d = lineDrawOf(line(30));
    expect(d.length).toBeCloseTo((2000 * Math.cos(Math.PI / 6)) + 50, 6);
    expect(d.x).toBeCloseTo(100 - 25, 6);
    expect(d.y).toBeCloseTo(50, 6);
  });
  for ( const [tilt, rotation] of [[30, 0], [-45, 0], [60, 135], [-80, 200], [90, 30], [-90, 300]] ) {
    it(`tilted ${tilt}°, turned ${rotation}°: every corner of the true Line falls in the drawing, the drawing's two ends touched`, () => {
      const l = line(tilt, rotation);
      const d = lineDrawOf(l);
      const spots = corners(l).map(c => inDrawn(d, rotation, l.width, c));
      for ( const { along, across } of spots ) {
        expect(along).toBeGreaterThanOrEqual(-1e-6);
        expect(along).toBeLessThanOrEqual(d.length + 1e-6);
        expect(Math.abs(across)).toBeLessThanOrEqual((l.width / 2) + 1e-6);
      }
      expect(Math.min(...spots.map(s => s.along))).toBeCloseTo(0, 6);
      expect(Math.max(...spots.map(s => s.along))).toBeCloseTo(d.length, 6);
      const back = lineStartOf({ ...l, ...d });
      expect(back.x).toBeCloseTo(l.x, 6);
      expect(back.y).toBeCloseTo(l.y, 6);
    });
  }
  it("straight down from a flyer: drawn as one square of its width", () => {
    expect(lineDrawOf(line(-90)).length).toBeCloseTo(100, 6);
  });
});

describe("a tilted Line takes what its true box holds (issue #380 step 8b)", () => {
  // The caster's mid-height at 2.5 ft (z = 50 px); the Line tilted 45° down toward a creature in a pit.
  const down = { x: 100, y: 50, z: 50, rotation: 0, length: 2000, width: 100, tilt: -45 };
  const box = (x, z, h=100) => ({ x0: x, y0: 0, x1: x + 100, y1: 100, z0: z, z1: z + h });
  it("the creature in the pit 10 ft down and 10 ft ahead is taken", () => {
    expect(withinLine(down, box(250, -250))).toBe(true);
  });
  it("a creature on the ground under the flat drawing, 25 ft ahead, is spared: the Line is already 20 ft below it", () => {
    expect(withinLine(down, box(600, 0))).toBe(false);
  });
});

describe("a Huge caster's Line on flat ground (issue #380 step 8b, AOE-46)", () => {
  // A Huge caster, 3 × 3 squares, 15 ft tall, at (0, 0) on the ground: its mid-height 7.5 ft (150 px), its Line starting on its right edge.
  const flat = (col, feet=0) => ({ x0: col * 100, y0: 100, x1: (col + 1) * 100, y1: 200, z0: feet * 20, z1: (feet + 5) * 20 });
  it("aimed at a Medium creature on the ground at its feet: its level band already takes it, so the Line stays level", () => {
    expect(levelLineTakes({ elevation: 0, height: 15, width: 5 }, { bottom: 0, top: 5 })).toBe(true);
  });
  it("aimed at a creature in a pit 10 ft down, beyond its band: it tilts down toward its middle and takes it", () => {
    expect(levelLineTakes({ elevation: 0, height: 15, width: 5 }, { bottom: -10, top: -5 })).toBe(false);
    const { tilt } = areaTiltOf("line", -7.5 - 7.5, 2.5);
    expect(withinLine({ x: 300, y: 150, z: 150, rotation: 0, length: 2000, width: 100, tilt }, flat(3, -10))).toBe(true);
  });
  it("aimed at bare ground on its floor: level, with the band of its space, 0 → 15 ft — the ground taken", () => {
    const { tilt } = areaTiltOf("line", 0, 10);
    expect(tilt).toBe(0);
    expect(regionElevationFor({ type: "line", size: 100, width: 5, tilt }, { elevation: 0, depth: 3 }, 5)).toEqual({ bottom: 0, top: 15 });
  });
});

describe("a Line aimed at a creature its level band takes stays level: flat tables unchanged (issue #380 step 8b)", () => {
  it("a Medium caster aiming at a Medium creature on its floor, at the same height: level", () => {
    expect(levelLineTakes({ elevation: 0, height: 5, width: 5 }, { bottom: 0, top: 5 })).toBe(true);
    expect(areaTiltOf("line", 2.5 - 2.5, 10).tilt).toBe(0);
  });
  it("a Gargantuan caster aiming at a Tiny creature on its floor: level", () => {
    expect(levelLineTakes({ elevation: 0, height: 20, width: 5 }, { bottom: 0, top: 2.5 })).toBe(true);
  });
  it("a creature flying above the band, or a flying caster aiming at the ground: it tilts", () => {
    expect(levelLineTakes({ elevation: 0, height: 5, width: 5 }, { bottom: 20, top: 25 })).toBe(false);
    expect(levelLineTakes({ elevation: 30, height: 5, width: 5 }, { bottom: 0, top: 5 })).toBe(false);
  });
  it("a creature just touching the band's top or its feet's level from below: not taken, it tilts", () => {
    expect(levelLineTakes({ elevation: 0, height: 5, width: 5 }, { bottom: 5, top: 10 })).toBe(false);
    expect(levelLineTakes({ elevation: 0, height: 5, width: 5 }, { bottom: -5, top: 0 })).toBe(false);
  });
});
