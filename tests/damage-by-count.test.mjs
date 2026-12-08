import { describe, expect, it } from "vitest";
import { countOfUse, formulaForCount, validateDamageByCount } from "../module/scripts/core/damage/damage-by-count.mjs";
import { ITEM_FIXES } from "../module/scripts/content/item-fixes.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";

describe("damageByCount: damage by the number created (Ring of Shooting Stars)", () => {
  const entry = ITEM_FIXES["ring-of-shooting-stars"];
  const rule = entry.damageByCount.GLyk6XaqTk5JOVQ8;
  it("a use's number: 1 plus the scaling", () => {
    expect(countOfUse(undefined)).toBe(1);
    expect(countOfUse(0)).toBe(1);
    expect(countOfUse(3)).toBe(4);
    expect(countOfUse(-1)).toBe(1);
  });
  it("the text's table: 4d12, 5d4, 2d6, 2d4; nothing out of the table", () => {
    expect([1, 2, 3, 4].map(n => formulaForCount(rule, n))).toEqual(["4d12", "5d4", "2d6", "2d4"]);
    expect(formulaForCount(rule, 5)).toBeNull();
    expect(formulaForCount(rule, undefined)).toBeNull();
    expect(formulaForCount(null, 1)).toBeNull();
  });
  it("the save without damage gets the one-sphere row", () => {
    const source = { effects: [], system: { activities: { GLyk6XaqTk5JOVQ8: { damage: { parts: [] } } } } };
    const [part] = dataFixPlan(source, entry.dataFixes).item["system.activities.GLyk6XaqTk5JOVQ8.damage.parts"];
    expect(part).toMatchObject({ number: 4, denomination: 12, types: ["lightning"] });
  });
  it("the key is validated", () => {
    const isId = v => (typeof v === "string") && /^[A-Za-z0-9]{16}$/.test(v);
    expect(validateDamageByCount(entry.damageByCount, "", isId)).toEqual([]);
    expect(validateDamageByCount({ GLyk6XaqTk5JOVQ8: { from: "x", formulas: ["1d4"] } }, "", isId)).toHaveLength(1);
    expect(validateDamageByCount({ GLyk6XaqTk5JOVQ8: { from: "sZwpvVE0OpUNXe2B", formulas: [] } }, "", isId)).toHaveLength(1);
    expect(validateEntry(entry)).toEqual([]);
  });
});
