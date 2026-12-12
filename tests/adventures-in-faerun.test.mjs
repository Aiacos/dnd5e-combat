import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { ADVENTURES_IN_FAERUN } from "../module/scripts/content/adventures-in-faerun.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("Adventures in Faerûn module: data fixes", () => {
  it("the list of fixes is valid, and reaches the shipped content", () => {
    for ( const [id, entry] of Object.entries(ADVENTURES_IN_FAERUN) ) {
      expect(validateDataFixes(entry.dataFixes), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
  });

  it("Orb of Damara requires attunement; one that says otherwise by hand is left alone", () => {
    const fixes = CONTENT["orb-of-damara"].dataFixes;
    expect(dataFixPlan({ system: { attunement: "" } }, fixes).item).toEqual({ "system.attunement": "required" });
    expect(planIsEmpty(dataFixPlan({ system: { attunement: "required" } }, fixes))).toBe(true);
    expect(planIsEmpty(dataFixPlan({ system: { attunement: "optional" } }, fixes))).toBe(true);
  });
});
