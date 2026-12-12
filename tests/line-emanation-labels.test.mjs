import { describe, it, expect } from "vitest";
import { heightLabel, lineLine, lineColumn, emanationColumn, MARK_KEYS } from "../module/scripts/core/areas/area-height.mjs";
import { withinLine, withinEmanation } from "../module/scripts/core/movement/space.mjs";

// Issue #380 step 8b-2: the H labels, the column under the pointer and the marks of the Line and the Emanation, from the very shapes
// the area tests (`withinLine`, `withinEmanation`). Pixels: 100 px = 5 ft (20 px a foot).
const ft = v => v * 20;

describe("a Line's H label (issue #380 step 8b-2)", () => {
  it("level: its band, as before (AOE-46)", () => {
    expect(heightLabel({ name: "Lightning Bolt", band: { bottom: 0, top: 5 } }).lines).toEqual([{ key: "Band", data: { bottom: 0, top: 5 } }]);
  });
  it("tilted 30° up: its start at the caster's mid-height, its far end 50 ft higher, its width around it", () => {
    const line = lineLine({ start: 2.5, length: 100, width: 5, tilt: 30 });
    expect(line.key).toBe("Ligne");
    expect(line.data.point).toBe(2.5);
    expect(line.data.bottom).toBeCloseTo(52.5 - 2.17, 1);
    expect(line.data.top).toBeCloseTo(52.5 + 2.17, 1);
    expect(heightLabel({ name: "", band: { bottom: -45, top: 50 }, line: { start: 2.5, length: 100, width: 5, tilt: 30 } }).lines[0].key).toBe("Ligne");
  });
  it("counted from the floor of the level shown", () => {
    expect(lineLine({ start: 32.5, length: 10, width: 5, tilt: -90 }, 30).data).toEqual({ point: 2.5, bottom: -7.5, top: -7.5 });
  });
});

describe("a tilted Line's column under the pointer is what it takes there (issue #380 step 8b-2)", () => {
  const down = { x: 100, y: 50, z: ft(2.5), rotation: 0, length: ft(100), width: ft(5), tilt: -45 };
  it("10 ft ahead of its start, its column is about 10 ft lower, 7 ft thick", () => {
    const c = lineColumn(down, { x: 100 + ft(10), y: 50 });
    expect(c.bottom / 20).toBeCloseTo(2.5 - 10 - 3.54, 1);
    expect(c.top / 20).toBeCloseTo(2.5 - 10 + 3.54, 1);
  });
  it("every height of the column is taken, none just past it", () => {
    const at = { x: 100 + ft(10), y: 50 };
    const c = lineColumn(down, at);
    const box = (z0, z1) => ({ x0: at.x - 0.5, x1: at.x + 0.5, y0: at.y - 0.5, y1: at.y + 0.5, z0, z1 });
    expect(withinLine(down, box(c.bottom + 1, c.top - 1))).toBe(true);
    expect(withinLine(down, box(c.top + 2, c.top + 20))).toBe(false);
    expect(withinLine(down, box(c.bottom - 20, c.bottom - 2))).toBe(false);
  });
  it("beside the Line: no column", () => {
    expect(lineColumn(down, { x: 100 + ft(10), y: 50 + ft(10) })).toBe(null);
  });
});

describe("an Emanation's H label and column (issue #380 step 8b-2)", () => {
  // Spirit Guardians, 15 ft, around a Medium caster on the ground at (0, 0): its space 0..100 px, feet 0 to head 5 ft.
  const around = { x0: 0, y0: 0, x1: 100, y1: 100, z0: 0, z1: ft(5) };
  const size = ft(15);
  it("its label: its band, said as an Emanation's", () => {
    expect(heightLabel({ name: "", band: { bottom: -15, top: 20 }, emanation: true }).lines)
      .toEqual([{ key: "Emanation", data: { bottom: -15, top: 20 } }]);
  });
  it("at the edge of its creature's space, its column is the full band; two squares off, lower; two squares off on the diagonal, thinner; past its size, none", () => {
    expect(emanationColumn(around, size, { x: 100, y: 50 })).toEqual({ bottom: ft(-15), top: ft(20) });
    const two = emanationColumn(around, size, { x: 100 + ft(10), y: 50 });
    expect(two.top / 20).toBeCloseTo(5 + Math.sqrt(225 - 100), 6);
    const corner = emanationColumn(around, size, { x: 100 + ft(10), y: 100 + ft(10) });
    expect(corner.top / 20).toBeCloseTo(5 + Math.sqrt(225 - 200), 6);
    expect(emanationColumn(around, size, { x: 100 + ft(16), y: 50 })).toBe(null);
  });
  it("its column is exactly what it takes there", () => {
    const at = { x: 100 + ft(10), y: 50 };
    const c = emanationColumn(around, size, at);
    const box = (z0, z1) => ({ x0: at.x - 0.01, x1: at.x, y0: at.y, y1: at.y + 0.01, z0, z1 });
    expect(withinEmanation({ around, size }, box(c.top - 1, c.top))).toBe(true);
    expect(withinEmanation({ around, size }, box(c.top + 1, c.top + 2))).toBe(false);
  });
});

describe("a mark's reason for the Line and the Emanation (issue #380 step 8b-2)", () => {
  it("outside a tilted Line, outside an Emanation: each its own text", () => {
    expect(MARK_KEYS.outsideLine).toBe("Marque.HorsLigne");
    expect(MARK_KEYS.outsideEmanation).toBe("Marque.HorsEmanation");
  });
});
