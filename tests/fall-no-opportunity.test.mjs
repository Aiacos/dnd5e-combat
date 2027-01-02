/** A fall: no Opportunity Attack for what it leaves, and nobody stopped in midair (core/engine/reaction.mjs). */
import { describe, it, expect } from "vitest";
import { leavesAt, crossingsLeft, entersAt, withoutMidair, isFall } from "../module/scripts/core/engine/reaction.mjs";

const walk = { action: "walk" }, fall = { action: "fall" };

describe("leaving a reach", () => {
  it("by a fall: not a leaving", () => {
    expect(leavesAt([5, 20], 5, [false, true])).toBe(-1);
    expect(crossingsLeft([5, 20], 5, { falls: [false, true] })).toBe(0);
  });
  it("opposites: walked out, then a fall: the walk counts; a fall within the reach, then walked out too", () => {
    expect(leavesAt([5, 10, 30], 5, [false, false, true])).toBe(0);
    expect(leavesAt([5, 5, 10], 5, [false, true, false])).toBe(1);
    expect(leavesAt([5, 5], 5)).toBe(-1);
    expect(leavesAt([10, 15], 5)).toBe(-1);
    expect(crossingsLeft([5, 10, 30], 5, { falls: [false, false, true] })).toBe(1);
  });
  it("entering by a fall still counts", () => {
    expect(crossingsLeft([20, 5], 5, { entering: true, falls: [false, true] })).toBe(1);
  });
});

describe("the points of a path that count", () => {
  it("of a fall, only where it ends", () => {
    const end = { ...fall, elevation: 0 };
    expect(withoutMidair([walk, fall, fall, end])).toEqual([walk, end]);
    expect(withoutMidair([walk, walk, fall, end])).toEqual([walk, walk, end]);
    expect(withoutMidair([walk, walk])).toHaveLength(2);
    expect([walk, end, undefined].map(isFall)).toEqual([false, true, false]);
  });
  it("falling past a creature does not enter its reach, landing next to it does", () => {
    const gaps = heights => heights.map(h => Math.abs(h - 20));
    const path = [40, 30, 20, 10, 0].map((elevation, n) => ({ elevation, action: n ? "fall" : "walk" }));
    expect(entersAt(gaps(withoutMidair(path).map(p => p.elevation)), 5)).toBe(-1);
    expect(entersAt(withoutMidair(path).map(p => p.elevation), 5)).toBe(1);
  });
});
