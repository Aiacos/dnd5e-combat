import { describe, it, expect } from "vitest";
import { validateEntry, mergeEntries } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { originBreakRule, originBreaks, reusedEnds, unperceivedEnds } from "../module/scripts/core/effects/endings.mjs";

/** Effect endings left for later by the Arcana Unleashed lots: Hypnotic Presence, Grasping Shot, Beguiling Shot. */
describe("endsWhen.unperceived: the bearer can neither see nor hear the caster", () => {
  it("ends only when both senses fail", () => {
    expect(unperceivedEnds({ sees: false, hears: false })).toBe(true);
    expect(unperceivedEnds({ sees: true, hears: false })).toBe(false);
    expect(unperceivedEnds({ sees: false, hears: true })).toBe(false);
  });

  it("a vision that can't tell decides nothing", () => {
    expect(unperceivedEnds({ sees: null, hears: false })).toBe(false);
  });

  it("the schema takes it as a flag", () => {
    expect(validateEntry({ endsWhen: { unperceived: true } })).toEqual([]);
    expect(validateEntry({ endsWhen: { unperceived: "yes" } })).toEqual(["endsWhen.unperceived: true or absent"]);
  });

  it("Hypnotic Presence ends at 10 feet and when the wizard is out of sight and hearing", () => {
    expect(CONTENT["hypnotic-presence"].endsWhen).toEqual({ apart: { distance: 10, units: "ft" }, unperceived: true });
  });
});

describe("endsWhen.reused: a new use of the activity ends the effect of the former one", () => {
  it("the activity that placed the effect, used again", () => {
    expect(reusedEnds({ placedBy: "mobpmrt8tFt5gDPp", used: "mobpmrt8tFt5gDPp" })).toBe(true);
  });

  it("another activity of the same item (its escape check) does not count", () => {
    expect(reusedEnds({ placedBy: "mobpmrt8tFt5gDPp", used: "escapeCheck00000", usedPlaces: false })).toBe(false);
    expect(reusedEnds({ placedBy: "mobpmrt8tFt5gDPp", used: "otherSave0000000", usedPlaces: true })).toBe(false);
  });

  it("origin unknown: any activity of the item that places effects", () => {
    expect(reusedEnds({ placedBy: null, used: "mobpmrt8tFt5gDPp", usedPlaces: true })).toBe(true);
    expect(reusedEnds({ placedBy: null, used: "escapeCheck00000", usedPlaces: false })).toBe(false);
    expect(reusedEnds({ placedBy: null, used: "" , usedPlaces: true })).toBe(false);
  });

  it("the schema takes it as a flag, and Grasping Shot declares it", () => {
    expect(validateEntry({ endsWhen: { reused: true } })).toEqual([]);
    expect(validateEntry({ endsWhen: { reused: 1 } })).toEqual(["endsWhen.reused: true or absent"]);
    expect(CONTENT["grasping-shot"].endsWhen).toEqual({ reused: true });
  });
});

describe("breaksOnOrigin: on anyone, or only on the bearer", () => {
  it("the list form ends on a gesture aimed at anyone (Friends)", () => {
    expect(originBreakRule(["attack"])).toEqual({ on: ["attack"], against: "any" });
    expect(originBreaks(["attack", "damage", "forcesSave"], "forcesSave", { aimsAtBearer: false })).toBe(true);
    expect(originBreaks(["attack"], "damage", { aimsAtBearer: true })).toBe(false);
  });

  it("`against: \"bearer\"` ends only on a gesture whose targets include the bearer", () => {
    const rule = { on: ["attack", "damage", "forcesSave"], against: "bearer" };
    expect(originBreaks(rule, "attack", { aimsAtBearer: true })).toBe(true);
    expect(originBreaks(rule, "attack", { aimsAtBearer: false })).toBe(false);
    expect(originBreaks({ on: ["attack"], against: "bearer" }, "forcesSave", { aimsAtBearer: true })).toBe(false);
  });

  it("nothing declared: nothing ends", () => {
    expect(originBreaks(undefined, "attack", { aimsAtBearer: true })).toBe(false);
    expect(originBreakRule(null)).toEqual({ on: [], against: "any" });
  });

  it("the schema takes both forms", () => {
    expect(validateEntry({ breaksOnOrigin: ["attack"] })).toEqual([]);
    expect(validateEntry({ breaksOnOrigin: { on: ["attack", "damage"], against: "bearer" } })).toEqual([]);
    expect(validateEntry({ breaksOnOrigin: { on: ["attack"] } })).toEqual([]);
    expect(validateEntry({ breaksOnOrigin: { on: ["spell"] } })).toHaveLength(1);
    expect(validateEntry({ breaksOnOrigin: { on: ["attack"], against: "ally" } })).toEqual(["breaksOnOrigin.against: any, bearer"]);
    expect(validateEntry({ breaksOnOrigin: { on: ["attack"], from: "x" } })).toEqual(["breaksOnOrigin.from: unknown key"]);
  });

  it("a world overlay replaces the object form whole", () => {
    const merged = mergeEntries([{ breaksOnOrigin: { on: ["attack"], against: "bearer" } }, { breaksOnOrigin: ["damage"] }]);
    expect(merged.breaksOnOrigin).toEqual(["damage"]);
  });
});

describe("chosenOrigin: the caster chooses the creature an effect comes from", () => {
  it("the schema: a distance and its units", () => {
    expect(validateEntry({ chosenOrigin: { distance: 30, units: "ft" } })).toEqual([]);
    expect(validateEntry({ chosenOrigin: { distance: 0, units: "ft" } })).toEqual(["chosenOrigin: { distance, units }"]);
    expect(validateEntry({ chosenOrigin: { distance: 30 } })).toEqual(["chosenOrigin: { distance, units }"]);
    expect(validateEntry({ chosenOrigin: { distance: 30, units: "ft", among: "allies" } })).toEqual(["chosenOrigin: { distance, units }"]);
  });

  it("Beguiling Shot: the archer or an ally within 30 feet charms; the charmer's gestures on that creature end it", () => {
    const entry = CONTENT["beguiling-shot"];
    expect(entry.chosenOrigin).toEqual({ distance: 30, units: "ft" });
    expect(entry.breaksOnOrigin).toEqual({ on: ["attack", "damage", "forcesSave"], against: "bearer" });
    expect(validateEntry(entry)).toEqual([]);
  });

  it("Friends keeps its ending on any creature", () => {
    expect(CONTENT.friends.breaksOnOrigin).toEqual(["attack", "damage", "forcesSave"]);
  });
});
