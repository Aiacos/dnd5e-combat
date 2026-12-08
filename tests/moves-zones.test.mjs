import { describe, it, expect } from "vitest";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { validateSwapPlaces, swapActivities, swapIssues, SIZE_ORDER } from "../module/scripts/core/movement/swap.mjs";
import { usageLimitIssues } from "../module/scripts/core/turn/limits.mjs";
import { hitInGroup, shouldTrigger, markHit } from "../module/scripts/core/areas/area.mjs";

const A = "XGlCM8g2WBOVrBsa";
const B = "X0xlrwpdQWfBfJTv";

describe("swapPlaces (Arcana lot 7, F6): from a teleport activity", () => {
  it("validation: an id or a list, teleport, maxSize only with teleport", () => {
    expect(validateSwapPlaces({ activity: A })).toEqual([]);
    expect(validateSwapPlaces({ activity: [A, B], teleport: true, maxSize: "med" })).toEqual([]);
    expect(validateSwapPlaces({ activity: A, teleport: true })).toEqual([]);
    expect(validateSwapPlaces({ activity: [] })).toHaveLength(1);
    expect(validateSwapPlaces({ activity: "short" })).toHaveLength(1);
    expect(validateSwapPlaces({ activity: A, teleport: false })).toHaveLength(1);
    expect(validateSwapPlaces({ activity: A, maxSize: "med" })).toHaveLength(1);
    expect(validateSwapPlaces({ activity: A, teleport: true, maxSize: "medium" })).toHaveLength(1);
    expect(validateSwapPlaces({ activity: A, extra: 1 })).toHaveLength(1);
    expect(validateEntry({ swapPlaces: { activity: [A, B], teleport: true, maxSize: "med" } })).toEqual([]);
    expect(validateEntry({ swapPlaces: { activity: A, teleport: "yes" } }).join()).toMatch(/swapPlaces/);
  });

  it("non-regression: Bait and Switch's declaration is still valid and covers its activity", () => {
    expect(validateEntry({ swapPlaces: { activity: "nYe2l7Rml0qyFbf6" } })).toEqual([]);
    expect(swapActivities({ activity: "nYe2l7Rml0qyFbf6" })).toEqual(["nYe2l7Rml0qyFbf6"]);
    expect(swapActivities({ activity: [A, B] })).toEqual([A, B]);
    expect(swapActivities(undefined)).toEqual([]);
  });

  it("too far, too large; an unknown size or no reach is not refused", () => {
    expect(swapIssues({}, { distance: 30, reach: 30 })).toEqual([]);
    expect(swapIssues({}, { distance: 35, reach: 30 })).toEqual(["far"]);
    expect(swapIssues({}, { distance: 500, reach: null })).toEqual([]);
    expect(swapIssues({ maxSize: "med" }, { distance: 10, reach: 30, size: "sm" })).toEqual([]);
    expect(swapIssues({ maxSize: "med" }, { distance: 10, reach: 30, size: "med" })).toEqual([]);
    expect(swapIssues({ maxSize: "med" }, { distance: 40, reach: 30, size: "lg" })).toEqual(["far", "size"]);
    expect(swapIssues({ maxSize: "med" }, { distance: 10, reach: 30, size: null })).toEqual([]);
    expect(swapIssues({}, { distance: 10, reach: 30, size: "grg" })).toEqual([]);
    expect(SIZE_ORDER.indexOf("med")).toBeLessThan(SIZE_ORDER.indexOf("lg"));
  });
});

describe("usageLimits.movement (Arcana lot 7, F6): a use paid with movement", () => {
  const rule = { oncePerTurn: true, movement: { distance: 15, units: "ft" } };
  const base = { inCombat: true, ownTurn: true, usedThisTurn: false, remaining: null };

  it("validation", () => {
    expect(validateEntry({ usageLimits: { [A]: { movement: { distance: 15, units: "ft" } } } })).toEqual([]);
    expect(validateEntry({ usageLimits: { [A]: { movement: { distance: 0, units: "ft" } } } }).join()).toMatch(/movement/);
    expect(validateEntry({ usageLimits: { [A]: { movement: { distance: 15 } } } }).join()).toMatch(/movement/);
    expect(validateEntry({ usageLimits: { [A]: { movement: 15 } } }).join()).toMatch(/movement/);
  });

  it("refused (forceable) when less movement is left than it costs", () => {
    expect(usageLimitIssues(rule, { ...base, movementLeft: 30, movementCost: 15 })).toEqual([]);
    expect(usageLimitIssues(rule, { ...base, movementLeft: 15, movementCost: 15 })).toEqual([]);
    expect(usageLimitIssues(rule, { ...base, movementLeft: 10, movementCost: 15 })).toEqual(["movementCost"]);
  });

  it("out of combat, or nothing measured: nothing to refuse; no `movement`: as before", () => {
    expect(usageLimitIssues(rule, { ...base, inCombat: false, movementLeft: 0, movementCost: 15 })).toEqual([]);
    expect(usageLimitIssues(rule, { ...base })).toEqual([]);
    expect(usageLimitIssues({ oncePerTurn: true }, { ...base, movementLeft: 0, movementCost: 15 })).toEqual([]);
  });
});

describe("zoneGroup (Arcana lot 7, F11): the areas of one cast are one area", () => {
  const key = "c1:1:0";
  const square = (hit=[]) => ({ on: ["enter", "turnEnd"], turnKey: key, hit, usage: "M1" });

  it("validation", () => {
    expect(ENTRY_KEYS).toContain("zoneGroup");
    expect(validateEntry({ zoneGroup: true })).toEqual([]);
    expect(validateEntry({ zoneGroup: false }).join()).toMatch(/zoneGroup/);
  });

  it("a creature already affected this turn by another square is not affected again", () => {
    const first = markHit(square(), { token: "T.Ghoul", turnKey: key });
    expect(hitInGroup([first], { event: "enter", token: "T.Ghoul", turnKey: key })).toBe(true);
    expect(hitInGroup([first], { event: "turnEnd", token: "T.Ghoul", turnKey: key })).toBe(true);
    // Its own square knows nothing of it: without the group, it would trigger again.
    expect(shouldTrigger(square(), { event: "enter", token: "T.Ghoul", turnKey: key })).toBe(true);
  });

  it("another creature, another turn, or a movement event: affected", () => {
    const first = markHit(square(), { token: "T.Ghoul", turnKey: key });
    expect(hitInGroup([first], { event: "enter", token: "T.Zombie", turnKey: key })).toBe(false);
    expect(hitInGroup([first], { event: "enter", token: "T.Ghoul", turnKey: "c1:2:0" })).toBe(false);
    expect(hitInGroup([first], { event: "moves", token: "T.Ghoul", turnKey: key })).toBe(false);
    expect(hitInGroup([], { event: "enter", token: "T.Ghoul", turnKey: key })).toBe(false);
    expect(hitInGroup([null, undefined], { event: "enter", token: "T.Ghoul", turnKey: key })).toBe(false);
  });
});
