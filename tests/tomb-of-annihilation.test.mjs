import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { TOMB_OF_ANNIHILATION } from "../module/scripts/content/tomb-of-annihilation.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const charged = (period, formula) => ({ system: { uses: { max: "3", recovery: [{ period, type: "formula", formula }] } } });

describe("Tomb of Annihilation module: data fixes", () => {
  it("every list of fixes is valid, and reaches the shipped content beside the keys the entry already had", () => {
    for ( const [id, entry] of Object.entries(TOMB_OF_ANNIHILATION) ) {
      expect(validateDataFixes(entry.dataFixes), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
    expect(CONTENT["wand-of-fear"].spellFixes).toBeDefined();
    expect(CONTENT["robe-of-scintillating-colors"].effectEnds).toBeDefined();
  });

  it("charges come back at dawn, in the same amount; a copy that already says dawn is left alone", () => {
    for ( const [id, formula] of [["robe-of-scintillating-colors", "1d3"], ["wand-of-fear", "1d6 + 1"]] ) {
      expect(dataFixPlan(charged("lr", formula), CONTENT[id].dataFixes).item, id)
        .toEqual({ "system.uses.recovery": [{ period: "dawn", type: "formula", formula }] });
      expect(planIsEmpty(dataFixPlan(charged("dawn", formula), CONTENT[id].dataFixes)), id).toBe(true);
      expect(planIsEmpty(dataFixPlan(charged("lr", "1d4"), CONTENT[id].dataFixes)), id).toBe(true);
    }
  });
});
