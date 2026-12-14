import { describe, it, expect } from "vitest";
import { aimFrom } from "../module/scripts/core/areas/self-area.mjs";
import { coneTiltOf, coneDrawAngle } from "../module/scripts/core/movement/space.mjs";

// Issue #380, step 6 (draft rows AOE-V14, AOE-V15, AOE-V11): the mouse alone aims a Cone of range Self — toward the token under it (its
// centre on the map, its middle in height), else toward the ground under it plus the caster's half-height. The pure parts the engine's
// aim (ui/area-aim.mjs) chains: the direction from the caster's space (`aimFrom`), the tilt (`coneTiltOf`), the drawing (`coneDrawAngle`).
// Pixels: a 100-px square = 5 ft. The caster, Medium, at (0, 0); its point on its right edge at 2.5 ft.
const body = { x: 0, y: 0, width: 100, height: 100 };
const pxPerFt = 100 / 5;
const aim = (toward, aimedHeight, pointHeight=2.5) => {
  const { x, y, rotation } = aimFrom(body, toward);
  const flat = Math.hypot(toward.x - x, toward.y - y) / pxPerFt;
  const { tilt, held } = coneTiltOf(aimedHeight - pointHeight, flat);
  return { rotation, tilt, held, drawn: coneDrawAngle(53.13, tilt) };
};

describe("the mouse's aim of a Cone (AOE-V14, AOE-V15)", () => {
  it("a token above, two squares away: points at its centre, tilted up toward its middle", () => {
    const r = aim({ x: 250, y: 50 }, 12.5);
    expect(r.rotation).toBeCloseTo(0, 6);
    expect(r.tilt).toBeCloseTo(53.13, 1);
    expect(r.drawn).toBeCloseTo(96.38, 1);
  });
  it("a token below, in a pit: tilted down", () => {
    expect(aim({ x: 250, y: 50 }, -5).tilt).toBeCloseTo(-45, 6);
  });
  it("bare ground on the caster's floor: level (AOE-V11)", () => {
    const r = aim({ x: 350, y: 250 }, 0 + 2.5);
    expect(r.tilt).toBe(0);
    expect(r.drawn).toBe(53.13);
  });
  it("a token straight below, next to the caster: held at 60°", () => {
    const r = aim({ x: 150, y: 50 }, -7.5);
    expect(r).toMatchObject({ tilt: -60, held: true });
  });
  it("stacked tokens: the aimed one decides — the flyer tilts the Cone, the creature under it keeps it level", () => {
    expect(aim({ x: 250, y: 50 }, 12.5).tilt).toBeGreaterThan(50);
    expect(aim({ x: 250, y: 50 }, 2.5).tilt).toBe(0);
  });
});
