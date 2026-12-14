import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

/** A part as the module ships it (dnd5e fills the rest with defaults). */
const shipped = (number, denomination, bonus, types=[]) => ({ custom: { enabled: false, formula: "" }, number, denomination, bonus, types,
  scaling: { number: 1 } });
/** A weapon with typed dice of its own and attack activities, each with one extra part. */
const weapon = (baseTypes, parts={}) => ({ system: { damage: { base: { number: 1, denomination: 6, bonus: "", types: baseTypes } },
  activities: Object.fromEntries(Object.entries(parts).map(([id, part]) => [id, { type: "attack", damage: { includeBase: false, parts: [part] } }])) } });

// identifier, activity, type, dice, bonus
const PARTS = [["spear", "xCDB21ybYScW5tzl", "piercing", 2, 8, "@mod"], ["alchemists-fire", "erzSHKfY4j0DRfaW", "fire", 1, 4, ""],
  ["bite", "HGj6XiyMgBSN8Qmt", "piercing", 1, 10, "@mod"], ["claws", "yYbc38KYisJ2OkHf", "slashing", 4, 4, "@mod"],
  ["claws", "rzS3e8lmTSDy9BFj", "psychic", 4, 6, "@mod"], ["bites", "dnd5eactivity000", "piercing", 2, 4, ""],
  ["bites", "KvQp71XohnYEr2jP", "piercing", 1, 4, ""]];

describe("#355: Tomb of Annihilation attacks shipped with dice and no damage type", () => {
  it("every list of fixes is valid, and the entries that had rules keep them", () => {
    for ( const id of ["mace", ...PARTS.map(p => p[0])] ) expect(validateDataFixes(CONTENT[id].dataFixes), id).toEqual([]);
    expect(CONTENT["alchemists-fire"].replacesAttack).toEqual(["NVclbplLi9uFhKQE"]);
    expect(CONTENT.bite.drain).toBe(true);
    expect(CONTENT["wand-of-fear"].dataFixes).toHaveLength(1);
  });

  it("the priests' Mace takes Bludgeoning; a typed mace is left alone", () => {
    expect(dataFixPlan(weapon([]), CONTENT.mace.dataFixes).item).toEqual({ "system.damage.base.types": ["bludgeoning"] });
    expect(planIsEmpty(dataFixPlan(weapon(["bludgeoning"]), CONTENT.mace.dataFixes))).toBe(true);
  });

  it("the dice of the one activity take the stat block's type and keep dice and bonus", () => {
    for ( const [id, activity, type, number, denomination, bonus] of PARTS ) {
      const path = `system.activities.${activity}.damage.parts`;
      const plan = dataFixPlan(weapon(["piercing"], { [activity]: shipped(number, denomination, bonus) }), CONTENT[id].dataFixes).item;
      expect(Object.keys(plan), activity).toEqual([path]);
      expect(plan[path], activity).toEqual([expect.objectContaining({ number, denomination, bonus, types: [type] })]);
    }
  });

  it("another item of the same identifier is not touched: other activity, other dice, typed dice, or no part at all", () => {
    for ( const [id, activity, , number, denomination, bonus] of PARTS ) {
      const fixes = CONTENT[id].dataFixes;
      expect(planIsEmpty(dataFixPlan(weapon([], { otherActivity000: shipped(number, denomination, bonus) }), fixes)), activity).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon([], { [activity]: shipped(3, 12, bonus) }), fixes)), activity).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon([], { [activity]: shipped(number, denomination, bonus, ["cold"]) }), fixes)), activity).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon([]), fixes)), activity).toBe(true);
    }
  });
});
