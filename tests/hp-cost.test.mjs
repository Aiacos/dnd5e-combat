import { describe, it, expect } from "vitest";
import { validateEntry, mergeEntries, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { hpCostFor, hpCostDamage } from "../module/scripts/core/health/hp-cost.mjs";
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
