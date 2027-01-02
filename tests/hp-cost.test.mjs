import { describe, it, expect } from "vitest";
import { validateEntry, mergeEntries, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { hpCostFor, hpCostDamage, costWaits, costDue } from "../module/scripts/core/health/hp-cost.mjs";
import { resolveEntry } from "../module/scripts/core/content/selectors.mjs";

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";

describe("hpCost: an item whose use costs hit points (issue #276)", () => {
  it("the key is part of the schema and validates its shape", () => {
    expect(ENTRY_KEYS).toContain("hpCost");
    for ( const ok of [{ formula: "1d4" }, { formula: "@prof", damageType: "necrotic" }, { formula: "2", irreducible: true },
      { formula: "1d6", damageType: "psychic", irreducible: true, activities: [A, B] }] ) expect(validateEntry({ hpCost: ok }), JSON.stringify(ok)).toEqual([]);
    for ( const bad of [true, "1d4", {}, { formula: "" }, { formula: 4 }, { formula: "1d4", damageType: "" }, { formula: "1d4", damageType: "Fire!" },
      { formula: "1d4", irreducible: false }, { formula: "1d4", activities: [] }, { formula: "1d4", activities: ["short"] },
      { formula: "1d4", to: "self" }] ) expect(validateEntry({ hpCost: bad }), JSON.stringify(bad)).toHaveLength(1);
  });

  it("its activities can be cited by role, like every other activity list (role selectors)", () => {
    expect(validateEntry({ hpCost: { formula: "1d4", activities: ["@save", "@attack:2"] } })).toEqual([]);
    expect(validateEntry({ hpCost: { formula: "1d4", activities: ["@spell"] } })).toHaveLength(1);
    const shape = { activities: [{ id: A, type: "attack", name: "" }, { id: B, type: "save", name: "" }], effects: [] };
    expect(resolveEntry({ hpCost: { formula: "1d4", activities: ["@save"] } }, shape).entry).toEqual({ hpCost: { formula: "1d4", activities: [B] } });
  });

  it("an upper layer corrects a field without restating the rule", () => {
    const merged = mergeEntries([{ hpCost: { formula: "1d4", damageType: "necrotic" } }, { hpCost: { formula: "1d6" } }]);
    expect(merged.hpCost).toEqual({ formula: "1d6", damageType: "necrotic" });
    expect(validateEntry(merged)).toEqual([]);
  });

  it("the rule applies to every activity, or to the ones it names", () => {
    expect(hpCostFor({ hpCost: { formula: "1" } }, A)).toEqual({ formula: "1" });
    expect(hpCostFor({ hpCost: { formula: "1" } }, undefined)).toEqual({ formula: "1" });
    expect(hpCostFor({ hpCost: { formula: "1", activities: [A] } }, A)).toBeTruthy();
    expect(hpCostFor({ hpCost: { formula: "1", activities: [A] } }, B)).toBe(null);
    expect(hpCostFor({}, A)).toBe(null);
    expect(hpCostFor(null, A)).toBe(null);
  });

  it("the damage applied: typed, and irreducible on demand; nothing for a total of 0", () => {
    expect(hpCostDamage({ formula: "1d4" }, 3)).toEqual({ damages: [{ value: 3 }], options: {} });
    expect(hpCostDamage({ formula: "1d4", damageType: "necrotic" }, 3)).toEqual({ damages: [{ value: 3, type: "necrotic" }], options: {} });
    expect(hpCostDamage({ formula: "1d4", damageType: "necrotic", irreducible: true }, 3.9))
      .toEqual({ damages: [{ value: 3, type: "necrotic" }], options: { ignore: { resistance: true, immunity: true, modification: true } } });
    expect(hpCostDamage({ formula: "0" }, 0)).toBe(null);
    expect(hpCostDamage({ formula: "-2" }, -2)).toBe(null);
  });
});

describe("when the cost is paid (#532: a use given up before it is applied costs nothing)", () => {
  it("a use that may still be given up holds its cost: a roll to come, a creature to place, an arrival to choose", () => {
    for ( const type of ["attack", "damage", "heal"] ) expect(costWaits({ type }), type).toBe(true);
    expect(costWaits({ type: "summon", places: true })).toBe(true);
    expect(costWaits({ type: "utility", teleports: true })).toBe(true);
  });

  it("opposite: a use that asks nothing after its payment holds nothing", () => {
    for ( const type of ["save", "utility", "check", "enchant", "summon", ""] ) expect(costWaits({ type }), type).toBe(false);
    expect(costWaits()).toBe(false);
  });

  it("the cost is due at once, once released, or at the first die", () => {
    expect(costDue()).toBe(true);
    expect(costDue({ held: false })).toBe(true);
    expect(costDue({ held: true, rolled: true })).toBe(true);
    expect(costDue({ held: true })).toBe(false);
  });
});
