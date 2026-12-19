import { describe, it, expect } from "vitest";
import { maximizeStepErrors, maximizePlacementErrors, rollTypes, rollDealsType, diceToMaximize } from "../module/scripts/core/damage/maximize.mjs";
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
  it("a die flavoured inside another part counts: 1d8[slashing] + 1d4[radiant] deals radiant", () => {
    const parts = [{ type: "slashing", flavors: ["radiant"] }];
    expect(rollTypes(parts)).toEqual(["slashing", "radiant"]);
    expect(rollDealsType(parts, "radiant")).toBe(true);
    expect(rollDealsType([{ type: "slashing", flavors: [] }], "radiant")).toBe(false);
  });
});

describe("maximize: which dice", () => {
  const sword = [{ type: "slashing", dice: [{ type: "slashing" }, { type: "radiant" }] }, { type: "poison", dice: [{ type: "poison" }] }];
  it("a whole roll takes every die that is not done, flavoured or not", () => {
    expect(diceToMaximize(sword, { dice: "roll" })).toEqual([[0, 0], [0, 1], [1, 0]]);
    const half = [{ dice: [{ type: "slashing", done: true }, { type: "radiant" }] }];
    expect(diceToMaximize(half, { dice: "roll" })).toEqual([[0, 1]]);
  });
  it("a type takes the dice that deal it, one by one (a flavoured die in a slashing part, a poison part)", () => {
    expect(diceToMaximize(sword, { dice: "type", damageType: "radiant" })).toEqual([[0, 1]]);
    expect(diceToMaximize(sword, { dice: "type", damageType: "poison" })).toEqual([[1, 0]]);
    expect(diceToMaximize(sword, { dice: "type", damageType: "acid" })).toEqual([]);
  });
  it("a die already at its maximum is not offered again (two boons on one roll)", () => {
    const done = [{ dice: [{ type: "radiant", done: true }, { type: "poison", done: true }] }];
    expect(diceToMaximize(done, { dice: "type", damageType: "poison" })).toEqual([]);
    expect(diceToMaximize(done, { dice: "roll" })).toEqual([]);
  });
  it("a part with no dice (a flat bonus) offers nothing", () => {
    expect(diceToMaximize([{ type: "radiant" }], { dice: "roll" })).toEqual([]);
  });
});
