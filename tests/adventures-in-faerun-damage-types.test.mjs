import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const weapon = types => ({ system: { damage: { base: { number: 3, denomination: 8, bonus: "", types } }, activities: {} } });

describe("#355: Adventures in Faerûn attacks shipped with dice and no damage type", () => {
  it("the Hill Giant's Tree Club takes Bludgeoning; the Monster Manual's typed copy is left alone", () => {
    const fixes = CONTENT["tree-club"].dataFixes;
    expect(validateDataFixes(fixes)).toEqual([]);
    expect(dataFixPlan(weapon([]), fixes).item).toEqual({ "system.damage.base.types": ["bludgeoning"] });
    expect(planIsEmpty(dataFixPlan(weapon(["bludgeoning"]), fixes))).toBe(true);
  });

  it("its Cultist and Frost Giant carry the Monster Manual's identifiers, fixed there", () => {
    expect(dataFixPlan(weapon([]), CONTENT["ritual-sickle"].dataFixes).item).toEqual({ "system.damage.base.types": ["slashing"] });
    expect(dataFixPlan(weapon([]), CONTENT["frost-axe"].dataFixes).item).toEqual({ "system.damage.base.types": ["slashing"] });
    expect(CONTENT["orb-of-damara"].dataFixes).toHaveLength(1);
  });
});
