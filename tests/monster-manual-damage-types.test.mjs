import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

/** A weapon as the module ships it: its own dice, and one attack activity with one extra part. */
const weapon = (baseTypes, activity=null, part=null) => ({ system: { damage: { base: { number: 2, denomination: 6, types: baseTypes } },
  activities: activity ? { [activity]: { type: "attack", damage: { includeBase: true, parts: part ? [part] : [] } } } : {} } });
const shipped = (number, denomination, bonus, types=[]) => ({ custom: { enabled: false, formula: "" }, number, denomination, bonus, types,
  scaling: { mode: "", number: 1, formula: "" } });

const BASE = [["ritual-sickle", "slashing"], ["frost-axe", "slashing"], ["draconic-strike", "slashing"], ["tail-stinger", "piercing"],
  ["umbral-dagger", "piercing"]];
const PART = [["grave-strike", "cyu0AKgdlXdB7Mys", "necrotic", 3, 8, ""], ["ram", "YI7aqJ7iiFSYAT7z", "bludgeoning", 2, 8, "@mod"]];

describe("#355: Monster Manual attacks shipped with dice and no damage type", () => {
  it("every list of fixes is valid, and the entries that had rules keep them", () => {
    for ( const [id] of [...BASE, ...PART] ) expect(validateDataFixes(CONTENT[id].dataFixes), id).toEqual([]);
    expect(CONTENT["draconic-strike"].dropsEffects).toEqual(["3EaKpE9izXLyKuZ0"]);
    expect(CONTENT["umbral-dagger"].stableAtZero).toBe(true);
  });

  it("the weapon's own dice take the stat block's type; a typed copy is left alone", () => {
    for ( const [id, type] of BASE ) {
      expect(dataFixPlan(weapon([]), CONTENT[id].dataFixes).item, id).toEqual({ "system.damage.base.types": [type] });
      expect(planIsEmpty(dataFixPlan(weapon(["force"]), CONTENT[id].dataFixes)), id).toBe(true);
    }
  });

  it("the extra dice of the one activity take theirs and keep their dice and bonus; anything else is not touched", () => {
    for ( const [id, activity, type, number, denomination, bonus] of PART ) {
      const path = `system.activities.${activity}.damage.parts`;
      const plan = dataFixPlan(weapon(["slashing"], activity, shipped(number, denomination, bonus)), CONTENT[id].dataFixes).item;
      expect(Object.keys(plan), id).toEqual([path]);
      // The whole list is written: a path into it (`parts.0.types`) made dnd5e 6.1 drop the part's dice (played, 2026-12-09).
      expect(plan[path], id).toEqual([expect.objectContaining({ number, denomination, bonus, types: [type] })]);
      // Already typed, other dice, another creature's item of the same identifier (another activity, or none): left alone.
      expect(planIsEmpty(dataFixPlan(weapon(["slashing"], activity, shipped(number, denomination, bonus, ["cold"])), CONTENT[id].dataFixes)), id).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon(["slashing"], activity, shipped(1, 6, bonus)), CONTENT[id].dataFixes)), id).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon(["bludgeoning"], "otherActivity000", shipped(number, denomination, bonus)), CONTENT[id].dataFixes)), id).toBe(true);
      expect(planIsEmpty(dataFixPlan(weapon(["bludgeoning"]), CONTENT[id].dataFixes)), id).toBe(true);
    }
  });
});
