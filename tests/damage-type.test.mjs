// Which damage type a roll deals once chosen — Elemental Adept on Chromatic Orb / Sorcerous Burst (Discord report), Conjure Minor
// Elementals' bonus 2d8 always acid (Core#321).
import { describe, it, expect } from "vitest";
import { rollDamageType, pickedType, adeptModifiers, dealtTypes, dealtTypeLists } from "../module/scripts/core/damage/damage-type.mjs";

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

describe("dealtTypes: what a declaration sees an activity deal before the roll (Core#356)", () => {
  const ORB_POISON = ["acid", "fire", "poison"];

  it("without a pick, every listed type (nothing chosen yet)", () => {
    expect(dealtTypes([ORB])).toEqual(ORB);
  });

  it("Chromatic Orb cast as cold no longer deals acid, fire or poison", () => {
    // The old fact tested the whole list: a "spell that deals acid, fire or poison" bonus matched an Orb cast as cold.
    expect(ORB.some(t => ORB_POISON.includes(t))).toBe(true);
    expect(dealtTypes([ORB], "cold")).toEqual(["cold"]);
    expect(dealtTypes([ORB], "cold").some(t => ORB_POISON.includes(t))).toBe(false);
    expect(dealtTypes([ORB], "fire")).toEqual(["fire"]);
  });

  it("only the list that offers the pick takes it; another part keeps its own type", () => {
    expect(dealtTypeLists([["fire", "thunder"], ["force"]], "thunder")).toEqual([["thunder"], ["force"]]);
    expect(dealtTypes([["fire", "thunder"], ["force"]], "thunder")).toEqual(["thunder", "force"]);
  });

  it("a type offered by no list (Psychic Spells) retypes every list, as runtime/areas does", () => {
    expect(dealtTypeLists([["fire"], ["cold"]], "psychic")).toEqual([["psychic"], ["psychic"]]);
  });

  it("the weapon step's type is the first list's, after the pick — not the first listed type", () => {
    expect(dealtTypeLists([["thunder", "fire"]], "fire")[0][0]).toBe("fire");
    expect(dealtTypeLists([["thunder", "fire"]])[0][0]).toBe("thunder");
  });

  it("empty lists stay empty, and an empty activity deals nothing", () => {
    expect(dealtTypes([], "fire")).toEqual([]);
    expect(dealtTypeLists([[], ["fire", "cold"]], "cold")).toEqual([[], ["cold"]]);
  });
});
