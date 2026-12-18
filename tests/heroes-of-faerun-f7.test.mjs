import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { effectHolds, isBloodiedHp } from "../module/scripts/core/characters/feats.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const ID = "abcdefghijklmnop";

// Lot F7 of Heroes of Faerun, brick 3: Bloodied in effectWhile.

describe("F7: isBloodiedHp", () => {
  it("above half: no; exactly half: yes; below: yes; 0 Hit Points: yes", () => {
    expect(isBloodiedHp({ value: 51, effectiveMax: 100 })).toBe(false);
    expect(isBloodiedHp({ value: 50, effectiveMax: 100 })).toBe(true);
    expect(isBloodiedHp({ value: 1, effectiveMax: 100 })).toBe(true);
    expect(isBloodiedHp({ value: 0, effectiveMax: 100 })).toBe(true);
  });
  it("an odd maximum is compared without rounding", () => {
    expect(isBloodiedHp({ value: 7, effectiveMax: 15 })).toBe(true);
    expect(isBloodiedHp({ value: 8, effectiveMax: 15 })).toBe(false);
  });
  it("no maximum, or no value: not Bloodied", () => {
    expect(isBloodiedHp({ value: 0, effectiveMax: 0 })).toBe(false);
    expect(isBloodiedHp({ value: undefined, effectiveMax: 10 })).toBe(false);
  });
  it("it follows the threshold of dnd5e", () => {
    expect(isBloodiedHp({ value: 60, effectiveMax: 100, threshold: 75 })).toBe(true);
    expect(isBloodiedHp({ value: 60, effectiveMax: 100, threshold: 50 })).toBe(false);
  });
});

describe("F7: effectWhile { bloodied: true }", () => {
  it("holds only for a Bloodied bearer", () => {
    expect(effectHolds({ bloodied: true }, { bloodied: true })).toBe(true);
    expect(effectHolds({ bloodied: true }, { bloodied: false })).toBe(false);
    expect(effectHolds({ bloodied: true }, {})).toBe(false);
  });
  it("combines with another condition", () => {
    expect(effectHolds({ bloodied: true, inCombat: true }, { bloodied: true, inCombat: false })).toBe(false);
  });
  it("validates true only", () => {
    expect(validateEntry({ effectWhile: { [ID]: { if: { bloodied: true } } } })).toEqual([]);
    expect(validateEntry({ effectWhile: { [ID]: { if: { bloodied: false } } } }).length).toBeGreaterThan(0);
    expect(validateEntry({ effectWhile: { [ID]: { if: { bloodied: "yes" } } } }).length).toBeGreaterThan(0);
  });
  it("the boon declares it on its carried effect", () => {
    expect(CONTENT["boon-of-desperate-resilience"].effectWhile["1wwg8ROyk0yY7iRA"].if).toEqual({ bloodied: true });
  });
});

describe("F7: the data fixes of the boon and of Spellfire Burst", () => {
  const source = {
    system: { activities: {
      l6QLAFvmupF6wqSw: { effects: [{ _id: "1wwg8ROyk0yY7iRA", uuid: null, level: {} }] },
      ouMd9bwtzVGBTTIy: { visibility: { level: { min: null, max: 13 } }, target: { affects: { count: "" } } },
      VDizxcmKZMIp6jYj: { visibility: { level: { min: null, max: 13 } }, target: { affects: { count: "" } } }
    } }
  };
  it("the boon's activity loses its link to the carried effect", () => {
    const plan = dataFixPlan(source, CONTENT["boon-of-desperate-resilience"].dataFixes);
    expect(plan.item["system.activities.l6QLAFvmupF6wqSw.effects"]).toEqual([]);
  });
  it("the Honed Radiant Burst shows from level 14; both name one creature; the base one keeps its levels", () => {
    const plan = dataFixPlan(source, CONTENT["spellfire-burst"].dataFixes);
    expect(plan.item["system.activities.ouMd9bwtzVGBTTIy.visibility.level"]).toEqual({ min: 14, max: null });
    expect(plan.item["system.activities.ouMd9bwtzVGBTTIy.target.affects.count"]).toBe("1");
    expect(plan.item["system.activities.VDizxcmKZMIp6jYj.target.affects.count"]).toBe("1");
    expect(plan.item).not.toHaveProperty("system.activities.VDizxcmKZMIp6jYj.visibility.level");
  });
  it("a fix does not touch data that was already edited", () => {
    const edited = structuredClone(source);
    edited.system.activities.ouMd9bwtzVGBTTIy.visibility.level = { min: 3, max: 20 };
    expect(dataFixPlan(edited, CONTENT["spellfire-burst"].dataFixes).item).not.toHaveProperty("system.activities.ouMd9bwtzVGBTTIy.visibility.level");
  });
});
