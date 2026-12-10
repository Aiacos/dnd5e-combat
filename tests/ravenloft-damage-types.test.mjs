import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

/** Dreadful Swipe as the module ships it: its die is a formula on a flag of the companion. */
const swipe = types => ({ system: { damage: { base: { number: 1, denomination: 4, bonus: "", types,
  custom: { enabled: true, formula: "1d(@flags.world.dsDie)" } } }, activities: {} } });

describe("#355: Ravenloft attacks shipped with dice and no damage type", () => {
  it("the Reanimated Companion's Dreadful Swipe takes Necrotic and keeps its formula; a typed copy is left alone", () => {
    const fixes = CONTENT["dreadful-swipe"].dataFixes;
    expect(validateDataFixes(fixes)).toEqual([]);
    expect(dataFixPlan(swipe([]), fixes).item).toEqual({ "system.damage.base.types": ["necrotic"] });
    expect(planIsEmpty(dataFixPlan(swipe(["necrotic"]), fixes))).toBe(true);
  });

  it("the module's copy of Grave Strike carries the Monster Manual's identifier and activity, fixed there", () => {
    expect(CONTENT["grave-strike"].dataFixes[0].path).toBe("system.activities.cyu0AKgdlXdB7Mys.damage.parts");
  });
});
