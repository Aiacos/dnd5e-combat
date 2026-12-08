import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { PHANDELVER } from "../module/scripts/content/phandelver.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

/** Data of the module as it ships (dnd-phandelver-below 3.1.0), reduced to the fields the fixes read. */
const MACE = { system: { properties: [], damage: { base: { number: 1, denomination: 6, types: ["radiant"] }, versatile: {} } } };
const STAFF = { system: { properties: ["mgc"], damage: { base: { types: ["bludgeoning"] }, versatile: {} },
  uses: { max: "10", recovery: [{ period: "lr", type: "formula", formula: "1d6 + 4" }] } } };

describe("Phandelver and Below module: data fixes", () => {
  it("every list of fixes is valid, and reaches the shipped content", () => {
    for ( const [id, entry] of Object.entries(PHANDELVER) ) {
      expect(validateDataFixes(entry.dataFixes), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
  });

  it("Cape of Enlargement requires attunement", () => {
    const fixes = CONTENT["silver-hemmed-cape"].dataFixes;
    expect(dataFixPlan({ system: { attunement: "" } }, fixes).item).toEqual({ "system.attunement": "required" });
    expect(planIsEmpty(dataFixPlan({ system: { attunement: "required" } }, fixes))).toBe(true);
  });

  it("Lightbringer: a +1 magic mace that deals bludgeoning damage", () => {
    expect(dataFixPlan(MACE, CONTENT.lightbringer.dataFixes).item).toEqual({
      "system.magicalBonus": 1, "system.properties": ["mgc"], "system.damage.base.types": ["bludgeoning"] });
    const fine = { system: { magicalBonus: 1, properties: ["mgc"], damage: { base: { types: ["bludgeoning"] } } } };
    expect(planIsEmpty(dataFixPlan(fine, CONTENT.lightbringer.dataFixes))).toBe(true);
  });

  it("Spider Staff: Versatile 1d8, charges back at dusk", () => {
    expect(dataFixPlan(STAFF, CONTENT["spider-staff"].dataFixes).item).toEqual({
      "system.properties": ["mgc", "ver"], "system.damage.versatile.number": 1, "system.damage.versatile.denomination": 8,
      "system.uses.recovery": [{ period: "dusk", type: "formula", formula: "1d6 + 4" }] });
  });

  it("on an NPC, where dnd5e adds \"gear\" to the list, the missing property is still added", () => {
    const mace = structuredClone(MACE); mace.system.properties = ["gear"];
    expect(dataFixPlan(mace, CONTENT.lightbringer.dataFixes).item["system.properties"]).toEqual(["mgc", "gear"]);
    const staff = structuredClone(STAFF); staff.system.properties = ["mgc", "gear"];
    expect(dataFixPlan(staff, CONTENT["spider-staff"].dataFixes).item["system.properties"]).toEqual(["mgc", "ver", "gear"]);
    const done = structuredClone(STAFF); done.system.properties = ["mgc", "ver", "gear"];
    expect("system.properties" in dataFixPlan(done, CONTENT["spider-staff"].dataFixes).item).toBe(false);
  });

  it("a staff edited by hand is left as it is, field by field", () => {
    const edited = structuredClone(STAFF);
    edited.system.properties = ["mgc", "fin"];
    edited.system.uses.recovery = [{ period: "dawn", type: "recoverAll" }];
    expect(Object.keys(dataFixPlan(edited, CONTENT["spider-staff"].dataFixes).item).sort())
      .toEqual(["system.damage.versatile.denomination", "system.damage.versatile.number"]);
  });
});
