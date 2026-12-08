import { describe, it, expect } from "vitest";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { MOMENTS } from "../module/scripts/core/engine/triggers.mjs";
import { normalizeSculpt, validateSculpt, sculptFor } from "../module/scripts/core/characters/sculpt.mjs";

describe("sculptSpells set (Arcana lot 9, F14)", () => {
  it("true is Sculpt Spells as before: Evocation, 1 + the level cast at, the caster left out", () => {
    expect(normalizeSculpt(true)).toEqual({ school: "evo", count: null, self: false, area: false, features: false, bonded: false });
    expect(sculptFor([{ rule: true }], { spell: true, school: "evo", level: 3 })).toEqual({ count: 4, self: false, bonds: [] });
    expect(sculptFor([{ rule: true }], { spell: true, school: "abj", level: 3 })).toBeNull();
    expect(sculptFor([{ rule: true }], { spell: false, area: true })).toBeNull();
    expect(validateEntry({ sculptSpells: true })).toEqual([]);
  });

  it("any school, a fixed count, the caster too, only with an area", () => {
    const rule = { school: null, count: 5, self: true, area: true };
    expect(sculptFor([{ rule }], { spell: true, school: "nec", level: 1, area: true })).toEqual({ count: 5, self: true, bonds: [] });
    expect(sculptFor([{ rule }], { spell: true, school: "nec", level: 1, area: false })).toBeNull();
    expect(sculptFor([{ rule: true }, { rule }], { spell: true, school: "evo", level: 6, area: true })).toEqual({ count: 7, self: true, bonds: [] });
  });

  it("bonded: the item's identifier while it has a use, features too; never a count", () => {
    const rule = { school: null, area: true, features: true, bonded: true };
    expect(sculptFor([{ rule, identifier: "bands", usesLeft: 1 }], { spell: false, area: true })).toEqual({ count: 0, self: false, bonds: ["bands"] });
    expect(sculptFor([{ rule, identifier: "bands", usesLeft: 0 }], { spell: false, area: true })).toBeNull();
    expect(sculptFor([{ rule, identifier: "bands", usesLeft: 1 }], { spell: true, school: "evo", area: false })).toBeNull();
  });

  it("validation", () => {
    expect(validateSculpt({ school: null, count: 5, self: true, area: true })).toEqual([]);
    expect(validateSculpt({ bonded: true, features: true })).toEqual([]);
    expect(validateSculpt({ count: 0 })).toHaveLength(1);
    expect(validateSculpt({ self: false })).toHaveLength(1);
    expect(validateSculpt({ bonded: true, count: 2 })).toHaveLength(1);
    expect(validateSculpt({ nope: true })).toHaveLength(1);
    expect(validateSculpt("yes")).toHaveLength(1);
    expect(validateEntry({ sculptSpells: { school: "" } }).join()).toMatch(/sculptSpells/);
  });
});

describe("Help and Heroic Inspiration (Arcana lot 9, F15)", () => {
  it("the helpsCheck moment opens a window", () => {
    expect(typeof MOMENTS.helpsCheck).toBe("string");
    expect(validateEntry({ triggers: [{ on: "helpsCheck", free: true, do: [{ type: "use", activity: "Byu4B3HZFwd56nuW", target: "source", free: true }] }] })).toEqual([]);
  });

  it("givesInspiration: an activity, self or its targets", () => {
    expect(ENTRY_KEYS).toContain("givesInspiration");
    expect(validateEntry({ givesInspiration: { activity: "A0knmPb3QQHbFO5C" } })).toEqual([]);
    expect(validateEntry({ givesInspiration: { activity: "A0knmPb3QQHbFO5C", self: true } })).toEqual([]);
    expect(validateEntry({ givesInspiration: { activity: "x" } }).join()).toMatch(/givesInspiration/);
    expect(validateEntry({ givesInspiration: { activity: "A0knmPb3QQHbFO5C", self: false } }).join()).toMatch(/givesInspiration/);
    expect(validateEntry({ givesInspiration: { activity: "A0knmPb3QQHbFO5C", to: "ally" } }).join()).toMatch(/givesInspiration/);
  });
});
