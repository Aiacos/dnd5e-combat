import { describe, it, expect } from "vitest";
import { castIdOf, followsCast, splitRuleBonus } from "../module/scripts/core/spells/once-per-cast.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("#291 (§569) once per cast", () => {
  it("a cast is its first usage message: chained rays and leaps point to it", () => {
    expect(castIdOf({ id: "first" })).toBe("first");
    expect(castIdOf({ id: "ray2", projectileOf: "first" })).toBe("first");
    expect(castIdOf({ id: "leap1", leapOf: "first" })).toBe("first");
    expect(castIdOf(null)).toBe(null);
  });

  it("a limited rule bonus stays on the first roll of the cast, leaves the later ones", () => {
    const affinity = { value: "@abilities.cha.mod", key: "elemental-affinity-fire" };
    const other = { value: "1d4", key: null };
    const keyOf = r => r.key;
    const first = splitRuleBonus([affinity, other], { keyOf, isSpent: () => false });
    expect(first).toEqual({ formula: "@abilities.cha.mod + 1d4", taken: ["elemental-affinity-fire"], dropped: [] });
    const later = splitRuleBonus([affinity, other], { keyOf, isSpent: k => k === "elemental-affinity-fire" });
    expect(later).toEqual({ formula: "1d4", taken: [], dropped: [affinity] });
    expect(splitRuleBonus([affinity], { keyOf, isSpent: () => true }).formula).toBe("");
    expect(splitRuleBonus([], { keyOf, isSpent: () => false })).toEqual({ formula: "", taken: [], dropped: [] });
  });

  it("Elemental Affinity: the engine's bonus once per cast, the Handbook 3.0.0 features limited", () => {
    expect(CONTENT["elemental-affinity"].triggers.every(t => t.oncePerCast === true)).toBe(true);
    for ( const type of ["acid", "cold", "fire", "lightning", "poison"] ) {
      expect(CONTENT[`elemental-affinity-${type}`]).toEqual({ oncePerCastRules: true });
    }
    expect(validateEntry({ oncePerCastRules: true })).toEqual([]);
    expect(validateEntry({ oncePerCastRules: "yes" })).toEqual(["oncePerCastRules: true or absent"]);
  });
});

describe("followsCast", () => {
  it("is true for a chained projectile or a leap, false for the use that starts the cast", () => {
    expect(followsCast({ projectileOf: "first" })).toBe(true);
    expect(followsCast({ leap: { of: "first" } })).toBe(true);
    expect(followsCast({ confirmed: true })).toBe(false);
    expect(followsCast(undefined)).toBe(false);
  });
});
