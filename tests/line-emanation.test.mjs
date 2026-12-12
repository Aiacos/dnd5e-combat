import { describe, it, expect } from "vitest";
import { withinLine, withinEmanation, regionElevationFor } from "../module/scripts/core/movement/space.mjs";

// Issue #380, step 8a (AOE-42, AOE-46): the Line and the Emanation as true volumes. Pixels, 100 px = 5 ft (20 px a foot).
const ft = v => v * 20;
/** A creature's box: its square's corner (in squares), its size in squares, its feet and height in feet. */
const creature = (col, row, { size=1, feet=0, height=5 }={}) => ({
  x0: col * 100, x1: (col + size) * 100, y0: row * 100, y1: (row + size) * 100, z0: ft(feet), z1: ft(feet + height)
});

describe("a Line is a box as high as it is wide (AOE-46)", () => {
  // Lightning Bolt, 100 × 5 ft, from the right edge of a Medium caster at (0, 0), toward the east, at its mid-height (2.5 ft).
  const bolt = { x: 100, y: 50, z: ft(2.5), rotation: 0, length: ft(100), width: ft(5) };
  it("takes a creature on the ground along it, near and far", () => {
    expect(withinLine(bolt, creature(3, 0))).toBe(true);
    expect(withinLine(bolt, creature(19, 0))).toBe(true);
  });
  it("spares a creature beside it, past its end, or flying above it", () => {
    expect(withinLine(bolt, creature(3, 1))).toBe(false);
    expect(withinLine(bolt, creature(22, 0))).toBe(false);
    expect(withinLine(bolt, creature(3, 0, { feet: 10 }))).toBe(false);
  });
  it("still takes a creature whose feet are a little above it, its body reaching down into it", () => {
    expect(withinLine(bolt, creature(3, 0, { feet: 4 }))).toBe(true);
  });
  it("tilted 45° down (step 8b sets it), it reaches a creature in a pit and leaves one on the ground under its path", () => {
    const down = { ...bolt, tilt: -45 };
    // 20 ft along the ground, the axis is ~20 ft down: a creature in a pit 20 ft deep is taken.
    expect(withinLine(down, creature(4, 0, { feet: -21 }))).toBe(true);
    expect(withinLine(down, creature(4, 0))).toBe(false);
    expect(withinLine(bolt, creature(4, 0, { feet: -21 }))).toBe(false);
  });
  it("its band: the caster's mid-height ± half its width; tilted, its far end's rise added", () => {
    expect(regionElevationFor({ type: "line", size: 100, width: 5 }, { elevation: 0, depth: 1 }, 5)).toEqual({ bottom: 0, top: 5 });
    const tilted = regionElevationFor({ type: "line", size: 100, width: 5, tilt: -30 }, { elevation: 0, depth: 1 }, 5);
    expect(tilted.bottom).toBeCloseTo(2.5 - 50 - (2.5 * Math.cos(Math.PI / 6)), 6);
  });
});

describe("an Emanation holds every point within its size of its creature's space (AOE-42)", () => {
  // Spirit Guardians, 15 ft, around a Medium caster at (0, 0) on the ground.
  const guardians = around => ({ around, size: ft(15) });
  const medium = creature(0, 0);
  it("takes every creature on the ground in its drawn square, corners included (flat tables unchanged)", () => {
    expect(withinEmanation(guardians(medium), creature(3, 3))).toBe(true);
    expect(withinEmanation(guardians(medium), creature(-3, 2))).toBe(true);
    // 15 ft from the caster's edge exactly: within (the drawing stops a square before, the core never offers it); 20 ft: out.
    expect(withinEmanation(guardians(medium), creature(4, 0))).toBe(true);
    expect(withinEmanation(guardians(medium), creature(5, 0))).toBe(false);
  });
  it("above: a flyer 15 ft over the caster's head is taken, one 20 ft over it is spared", () => {
    expect(withinEmanation(guardians(medium), creature(0, 1, { feet: 20 }))).toBe(true);
    expect(withinEmanation(guardians(medium), creature(0, 1, { feet: 25 }))).toBe(false);
  });
  it("the corners round off in height: 10 ft out and 12 ft above the head is past 15 ft", () => {
    expect(withinEmanation(guardians(medium), creature(3, 0, { feet: 17 }))).toBe(false);
    expect(withinEmanation(guardians(medium), creature(3, 0, { feet: 10 }))).toBe(true);
  });
  it("below: a creature in a pit 15 ft under the caster's feet is taken, 20 ft under it is spared", () => {
    expect(withinEmanation(guardians(medium), creature(0, 1, { feet: -20 }))).toBe(true);
    expect(withinEmanation(guardians(medium), creature(0, 1, { feet: -25 }))).toBe(false);
  });
  it("around a Large caster: measured from its whole space, feet to head", () => {
    const large = creature(0, 0, { size: 2, height: 10 });
    expect(withinEmanation(guardians(large), creature(4, 4))).toBe(true);
    expect(withinEmanation(guardians(large), creature(6, 0))).toBe(false);
    expect(withinEmanation(guardians(large), creature(0, 2, { feet: 25 }))).toBe(true);
    expect(withinEmanation(guardians(large), creature(0, 2, { feet: 30 }))).toBe(false);
  });
  it("follows its creature: read where the caster stands now, flying included", () => {
    const flying = creature(0, 0, { feet: 30 });
    expect(withinEmanation(guardians(flying), creature(1, 0))).toBe(false);
    expect(withinEmanation(guardians(flying), creature(1, 0, { feet: 30 }))).toBe(true);
  });
});
