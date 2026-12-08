// Which damage type a roll deals once chosen — Elemental Adept on Chromatic Orb / Sorcerous Burst (Discord report), Conjure Minor
// Elementals' bonus 2d8 always acid (Core#321).
import { describe, it, expect } from "vitest";
import { rollDamageType, pickedType, adeptModifiers } from "../module/scripts/core/damage/damage-type.mjs";

const ORB = ["acid", "cold", "fire", "lightning", "poison", "thunder"];

describe("rollDamageType: the type a damage roll deals, not every type its part could deal", () => {
  it("is the chosen type of a part that offers several (Chromatic Orb cast as fire)", () => {
    expect(rollDamageType({ type: "fire", types: ORB })).toBe("fire");
  });

  it("an Elemental Adept (thunder) does not apply to an Orb cast as fire, though thunder is in its list", () => {
    // The old check compared the feat's type with `[type, ...types]`: thunder was found in the list, and 1s became 2s.
    const options = { type: "fire", types: ORB };
    expect([options.type, ...options.types].includes("thunder")).toBe(true);
    expect(rollDamageType(options) === "thunder").toBe(false);
    expect(rollDamageType({ type: "thunder", types: ORB })).toBe("thunder");
  });

  it("falls back on the only, or first, type of the list when none is set (dnd5e's own default)", () => {
    expect(rollDamageType({ types: ["cold"] })).toBe("cold");
    expect(rollDamageType({ types: new Set(["acid", "cold"]) })).toBe("acid");
    expect(rollDamageType({})).toBe(null);
    expect(rollDamageType(undefined)).toBe(null);
  });
});

describe("pickedType: a bonus part offering several types takes the author's choice (Core#321)", () => {
  const CME = ["acid", "cold", "fire", "lightning"];
  it("takes the chosen type when it is one of the part's", () => {
    expect(pickedType(CME, "lightning")).toBe("lightning");
    expect(pickedType(CME, "cold")).toBe("cold");
  });
  it("takes the first without a choice, or with a type the part does not offer", () => {
    expect(pickedType(CME, undefined)).toBe("acid");
    expect(pickedType(CME, null)).toBe("acid");
    expect(pickedType(CME, "radiant")).toBe("acid");
    expect(pickedType([], "fire")).toBe(null);
  });
});

describe("adeptModifiers: Elemental Adept treats a 1 as a 2 on each die", () => {
  it("adds min2 to a plain die and keeps the other modifiers", () => {
    expect(adeptModifiers([])).toEqual(["min2"]);
    expect(adeptModifiers(["r1"])).toEqual(["r1", "min2"]);
  });
  it("leaves a die that already has a minimum alone (no second min)", () => {
    expect(adeptModifiers(["min2"])).toEqual(["min2"]);
    expect(adeptModifiers(["min3"])).toEqual(["min3"]);
  });
  it("does not change the array it is given", () => {
    const mods = ["r1"];
    adeptModifiers(mods);
    expect(mods).toEqual(["r1"]);
  });
});
