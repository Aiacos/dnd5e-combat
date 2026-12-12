/**
 * #368: Stick of Dynamite. A data fix whose path went through a list index (`damage.parts.0.custom.formula`) made Foundry rebuild the
 * whole list from that one field: the damage part lost its dice and type. The fix now replaces the whole list, the validator refuses
 * any path through a list index, and a stick already damaged in a world is repaired by the same fixes (diagnostic « data-fixes »).
 */
import { describe, it, expect } from "vitest";
import { dataFixPlan, validateDataFixes, throughListIndex, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const BUNDLE = "4aJqDXopO4psnUXg";
const PARTS = `system.activities.${BUNDLE}.damage.parts`;
const fixes = CONTENT["dynamite-stick"].dataFixes;
/** A part as dnd5e stores it, with the data's formula. */
const part = (formula, overrides={}) => ({ custom: { enabled: true, formula }, number: 3, denomination: 6, bonus: "",
  types: ["force"], scaling: { mode: "", number: 1 }, ...overrides });
const stick = parts => ({ system: { activities: { [BUNDLE]: { _id: BUNDLE, damage: { parts } } } }, effects: [] });

describe("#368: a data fix never goes through a list index", () => {
  it("spots a numeric segment", () => {
    expect(throughListIndex("system.activities.abc.damage.parts.0.custom.formula")).toBe(true);
    expect(throughListIndex("system.changes.12")).toBe(true);
    expect(throughListIndex("system.activities.4aJqDXopO4psnUXg.damage.parts")).toBe(false);
  });
  it("the validator refuses such a path, effect fixes included", () => {
    expect(validateDataFixes([{ path: "system.activities.4aJqDXopO4psnUXg.damage.parts.0.custom.formula", value: "1d6" }])[0])
      .toMatch(/list index/);
    expect(validateDataFixes([{ effect: "aaaaaaaaaaaaaaaa", path: "system.changes.0.value", value: "+1" }])[0]).toMatch(/list index/);
    expect(validateDataFixes([{ path: PARTS, value: [] }])).toEqual([]);
  });
  it("no shipped fix goes through a list index", () => {
    const bad = Object.entries(CONTENT).flatMap(([id, e]) => (e.dataFixes ?? []).filter(f => f.path && throughListIndex(f.path)).map(f => `${id}: ${f.path}`));
    expect(bad).toEqual([]);
  });
});

describe("#368: Stick of Dynamite", () => {
  it("the book's part keeps its dice and type, only the formula changes", () => {
    const { data } = withDataFixes(stick([part("(3 + @scaling)d6")]), fixes);
    expect(data.system.activities[BUNDLE].damage.parts).toEqual([part("(2 + @scaling)d6")]);
  });
  it("a part changed by hand does not move", () => {
    expect(dataFixPlan(stick([part("(3 + @scaling)d6", { types: ["fire"] })]), fixes).fields).toEqual([]);
    expect(dataFixPlan(stick([part("(1 + @scaling)d6")]), fixes).fields).toEqual([]);
  });
  it("a stick damaged by the old fix is repaired whole", () => {
    const damaged = [{ custom: { enabled: false, formula: "(2 + @scaling)d6" }, number: null, denomination: null, bonus: "", types: [],
      scaling: { mode: "", number: null, formula: "" } }];
    const { data, fields } = withDataFixes(stick(damaged), fixes);
    expect(fields).toEqual([PARTS]);
    expect(data.system.activities[BUNDLE].damage.parts).toEqual([part("(2 + @scaling)d6")]);
  });
  it("a fixed stick is left alone", () => {
    expect(dataFixPlan(stick([part("(2 + @scaling)d6")]), fixes).fields).toEqual([]);
  });
});
