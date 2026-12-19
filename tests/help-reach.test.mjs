import { describe, it, expect } from "vitest";
import { validateHelpReach, widestHelpReach, perceivesHelper, unperceivedBeyondTouch } from "../module/scripts/core/turn/help-reach.mjs";

describe("helpReach: validation", () => {
  it("accepts the Melodic shape", () => expect(validateHelpReach({ value: 30, units: "ft", perceived: true })).toEqual([]));
  it("accepts a reach that needs no perception", () => expect(validateHelpReach({ value: 9, units: "m" })).toEqual([]));
  it("refuses a missing or non-positive value", () => {
    expect(validateHelpReach({ units: "ft" }).length).toBeGreaterThan(0);
    expect(validateHelpReach({ value: 0, units: "ft" }).length).toBeGreaterThan(0);
    expect(validateHelpReach({ value: -5, units: "ft" }).length).toBeGreaterThan(0);
  });
  it("refuses a missing unit, an unknown key, a perceived other than true, a non-object", () => {
    expect(validateHelpReach({ value: 30 }).length).toBeGreaterThan(0);
    expect(validateHelpReach({ value: 30, units: "ft", bogus: 1 }).length).toBeGreaterThan(0);
    expect(validateHelpReach({ value: 30, units: "ft", perceived: false }).length).toBeGreaterThan(0);
    expect(validateHelpReach(30).length).toBeGreaterThan(0);
  });
});

describe("helpReach: the widest of several", () => {
  const feet = r => (r.units === "m" ? r.value * 3.28084 : r.value);
  it("takes the longest, whatever the unit", () => {
    expect(widestHelpReach([{ value: 20, units: "ft" }, { value: 9, units: "m" }, { value: 15, units: "ft" }], feet)).toEqual({ value: 9, units: "m" });
  });
  it("is null with none", () => { expect(widestHelpReach([], feet)).toBeNull(); expect(widestHelpReach(undefined, feet)).toBeNull(); });
});

describe("helpReach: perception", () => {
  it("a creature that sees OR hears perceives", () => {
    expect(perceivesHelper(true, false)).toBe(true);
    expect(perceivesHelper(false, true)).toBe(true);
    expect(perceivesHelper(true, true)).toBe(true);
  });
  it("neither sees nor hears: does not", () => expect(perceivesHelper(false, false)).toBe(false));
  it("an unknown sight never makes it imperceptible", () => {
    expect(perceivesHelper(null, false)).toBe(true);
    expect(perceivesHelper(false, null)).toBe(true);
  });
  it("only beyond touch, only for a reach that asks for it", () => {
    const reach = { value: 30, units: "ft", perceived: true };
    expect(unperceivedBeyondTouch(reach, true, false)).toBe(true);
    expect(unperceivedBeyondTouch(reach, false, false)).toBe(false);   // at touch: the common rule, no condition
    expect(unperceivedBeyondTouch(reach, true, true)).toBe(false);
    expect(unperceivedBeyondTouch({ value: 30, units: "ft" }, true, false)).toBe(false);
    expect(unperceivedBeyondTouch(null, true, false)).toBe(false);
  });
});

describe("helpReach: declaration of Harper Agent", () => {
  it("is 30 ft, perceived, declared once", async () => {
    const { CONTENT } = await import("../module/scripts/content/index.mjs");
    expect(CONTENT["harper-agent"].helpReach).toEqual({ value: 30, units: "ft", perceived: true });
  });
});
