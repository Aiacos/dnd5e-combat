import { describe, it, expect } from "vitest";
import { maximizeStepErrors, maximizePlacementErrors, rollTypes, rollDealsType, partsToMaximize } from "../module/scripts/core/damage/maximize.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const ID = "abcdefghijklmnop";
const FACTS = { "roll.dealsType": () => true };
const problems = entry => validateEntry(entry, { facts: FACTS });
const entry = (step, extra = {}) => ({ triggers: [{ on: "preDamageRoll", if: { "roll.dealsType": "radiant" }, ask: { uses: ID }, do: [step], ...extra }] });

describe("maximize: the step", () => {
  it("accepts the whole roll, and a type", () => {
    expect(maximizeStepErrors({ type: "maximize", dice: "roll" }, "x")).toEqual([]);
    expect(maximizeStepErrors({ type: "maximize", dice: "type", damageType: "poison" }, "x")).toEqual([]);
  });
  it("refuses a type without its damage type, a whole roll with one, an unknown dice value, an unknown key", () => {
    expect(maximizeStepErrors({ type: "maximize", dice: "type" }, "x")).toHaveLength(1);
    expect(maximizeStepErrors({ type: "maximize", dice: "type", damageType: "mud" }, "x")).toHaveLength(1);
    expect(maximizeStepErrors({ type: "maximize", dice: "roll", damageType: "poison" }, "x")).toHaveLength(1);
    expect(maximizeStepErrors({ type: "maximize", dice: "some" }, "x").length).toBeGreaterThan(0);
    expect(maximizeStepErrors({ type: "maximize", dice: "roll", every: 2 }, "x")).toHaveLength(1);
  });
  it("needs ask, preDamageRoll only, and no other step", () => {
    expect(maximizePlacementErrors({ on: ["preDamageRoll"], ask: { uses: ID }, do: [{ type: "maximize" }] }, "x")).toEqual([]);
    expect(maximizePlacementErrors({ on: ["preDamageRoll"], do: [{ type: "maximize" }] }, "x")).toHaveLength(1);
    expect(maximizePlacementErrors({ on: ["preAttackRoll"], ask: true, do: [{ type: "maximize" }] }, "x")).toHaveLength(1);
    expect(maximizePlacementErrors({ on: ["preDamageRoll"], ask: true, do: [{ type: "maximize" }, { type: "crit" }] }, "x")).toHaveLength(1);
  });
});

describe("maximize: in a content entry", () => {
  it("a valid declaration passes", () => {
    expect(problems(entry({ type: "maximize", dice: "roll" }))).toEqual([]);
    expect(problems(entry({ type: "maximize", dice: "type", damageType: "poison" }))).toEqual([]);
  });
  it("an invalid one is reported", () => {
    expect(problems(entry({ type: "maximize", dice: "type" })).length).toBeGreaterThan(0);
    const noAsk = entry({ type: "maximize", dice: "roll" }); delete noAsk.triggers[0].ask;
    expect(problems(noAsk).length).toBeGreaterThan(0);
  });
});

describe("maximize: what a roll deals", () => {
  const sword = [{ type: "slashing" }, { type: "radiant", types: ["radiant"] }];
  it("reads the chosen type, else the list a part offers", () => {
    expect(rollTypes(sword)).toEqual(["slashing", "radiant"]);
    expect(rollTypes([{ types: ["fire", "poison"] }])).toEqual(["fire", "poison"]);
    expect(rollTypes([{ type: "acid", types: ["acid", "fire"] }])).toEqual(["acid"]);
    expect(rollTypes([])).toEqual([]);
  });
  it("tells whether the roll deals a type", () => {
    expect(rollDealsType(sword, "radiant")).toBe(true);
    expect(rollDealsType([{ type: "slashing" }], "radiant")).toBe(false);
    expect(rollDealsType([{ type: "slashing" }], ["radiant", "slashing"])).toBe(true);
    expect(rollDealsType([{ type: "healing" }], "radiant")).toBe(false);
  });
  it("a whole roll maximizes every part", () => {
    expect(partsToMaximize(sword, { dice: "roll" })).toEqual([0, 1]);
  });
  it("a type maximizes the parts of that type only (the part that has not chosen one is left)", () => {
    const dagger = [{ type: "piercing" }, { type: "poison" }, { types: ["fire", "poison"] }];
    expect(partsToMaximize(dagger, { dice: "type", damageType: "poison" })).toEqual([1]);
    expect(partsToMaximize(dagger, { dice: "type", damageType: "acid" })).toEqual([]);
  });
});
