import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { usesSpentEnds } from "../module/scripts/core/effects/endings.mjs";
import { resistableTypes, resistOptions, resistStepErrors, matchingResistOption, typedResistEffects } from "../module/scripts/core/damage/typed-resistance.mjs";
import { plainCost, isShort } from "../module/scripts/core/turn/resources.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const ID = "abcdefghijklmnop";
const EFFECTS = { acid: "Dqub3USZoPPxwiLE", cold: "jool4VGnsBOI3AyP", fire: "no9gAtdli0aOOueV", lightning: "BFluXbNH5nXNnzId", thunder: "R2rdmvqYSGl1cHhD" };
const hit = (...parts) => parts.map(([type, value]) => ({ type, value }));

// Lot F8 of Heroes of Faerun, spell 1: Elminster's Effulgent Spheres.

describe("F8: endsWhen.usesSpent", () => {
  it("ends only when the item has uses and none is left", () => {
    expect(usesSpentEnds({ max: 9, value: 0 })).toBe(true);
    expect(usesSpentEnds({ max: 9, value: 1 })).toBe(false);
    expect(usesSpentEnds({ max: 0, value: 0 })).toBe(false);
    expect(usesSpentEnds({})).toBe(false);
    expect(usesSpentEnds(undefined)).toBe(false);
  });
  it("validates a list of effect ids, and nothing else", () => {
    expect(validateEntry({ endsWhen: { usesSpent: [ID] } })).toEqual([]);
    expect(validateEntry({ endsWhen: { usesSpent: true } }).length).toBeGreaterThan(0);
    expect(validateEntry({ endsWhen: { usesSpent: [] } }).length).toBeGreaterThan(0);
    expect(validateEntry({ endsWhen: { usesSpent: ["short"] } }).length).toBeGreaterThan(0);
  });
});

describe("F8: resistableTypes", () => {
  it("keeps the named types the blow really deals, once each, in order", () => {
    expect(resistableTypes(hit(["fire", 10], ["cold", 4], ["fire", 3]), EFFECTS)).toEqual(["fire", "cold"]);
  });
  it("leaves out a type that is not named (a hail storm's bludgeoning), a part of 0, healing and temporary hit points", () => {
    expect(resistableTypes(hit(["bludgeoning", 9], ["fire", 0], ["healing", 5], ["temphp", 5]), EFFECTS)).toEqual([]);
    expect(resistableTypes(hit(["slashing", 9], ["cold", 2]), EFFECTS)).toEqual(["cold"]);
  });
  it("leaves out a type the bearer already resists or is immune to", () => {
    expect(resistableTypes(hit(["fire", 9], ["acid", 3]), EFFECTS, { resisted: ["fire"] })).toEqual(["acid"]);
    expect(resistableTypes(hit(["fire", 9]), EFFECTS, { immune: new Set(["fire"]) })).toEqual([]);
  });
  it("a type named by an inherited key of the map is not a type", () => {
    expect(resistableTypes(hit(["toString", 4]), EFFECTS)).toEqual([]);
  });
});

describe("F8: resistOptions", () => {
  it("one option per type, each carrying its own effect and its own button text", () => {
    const base = { name: "Effulgent Spheres", activity: "x", resistEffects: EFFECTS, resist: true };
    const out = resistOptions(base, ["fire", "cold"], t => t.toUpperCase(), (o, t) => `${o.name}: ${t}`);
    expect(out.map(o => [o.resistType, o.resistEffect, o.label])).toEqual([
      ["fire", EFFECTS.fire, "Effulgent Spheres: FIRE"], ["cold", EFFECTS.cold, "Effulgent Spheres: COLD"]]);
    expect(base).not.toHaveProperty("resistType");
  });
  it("no resistable type: no option", () => {
    expect(resistOptions({ resistEffects: EFFECTS }, [], t => t, () => "")).toEqual([]);
  });
});

describe("F8: the `resist` step with effects", () => {
  it("is valid at takesDamage with a use", () => {
    const entry = { triggers: [{ on: "takesDamage", do: [{ type: "use" }, { type: "resist", effects: { fire: ID } }] }] };
    expect(validateEntry(entry)).toEqual([]);
  });
  it("is refused with a bad map, an unknown type or key, or without a use", () => {
    expect(resistStepErrors({ type: "resist", effects: {} }, "x").length).toBeGreaterThan(0);
    expect(resistStepErrors({ type: "resist", effects: { cheese: ID } }, "x").length).toBeGreaterThan(0);
    expect(resistStepErrors({ type: "resist", effects: { fire: "short" } }, "x").length).toBeGreaterThan(0);
    expect(resistStepErrors({ type: "resist", effects: { fire: ID }, more: 1 }, "x").length).toBeGreaterThan(0);
    expect(resistStepErrors({ type: "resist" }, "x")).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "takesDamage", do: [{ type: "resist", effects: { fire: ID } }] }] }).length).toBeGreaterThan(0);
  });
  it("without effects it still needs a hit window (Hunter's Defense is unchanged)", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "resist" }] }] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "takesDamage", do: [{ type: "use" }, { type: "resist" }] }] }).length).toBeGreaterThan(0);
  });
});

describe("F8: the Effulgent Spheres' declarations", () => {
  const entry = CONTENT["effulgent-spheres"];
  it("are valid and complete", () => {
    expect(validateEntry(entry)).toEqual([]);
    expect(entry.endsWhen.usesSpent).toEqual(["A9xO0s6vBbdsnF8i"]);
    expect(Object.keys(entry.usageLimits)).toEqual(["DgArj81LsdVxGk2q", "waTx1EQN0rVbAgQs"]);
    expect(Object.values(entry.usageLimits).every(l => l.whileEffect === "A9xO0s6vBbdsnF8i")).toBe(true);
  });
  it("the five Resistance effects end when the caster's next turn starts, each of them", () => {
    expect(Object.keys(entry.effectEnds).sort()).toEqual(Object.values(EFFECTS).sort());
    expect(Object.values(entry.effectEnds).every(v => v === "casterTurnStart")).toBe(true);
    expect(entry.triggers[0].do[1].effects).toEqual(EFFECTS);
  });
  it("keeps the lot F0 fixes (the Thunder Sphere, the ranged Energy Blast)", () => {
    const paths = entry.dataFixes.map(f => f.path);
    expect(paths).toContain("system.changes");
    expect(paths).toContain("system.activities.waTx1EQN0rVbAgQs.attack.type.value");
  });
});

describe("F8: the Cast activity's consumption fix", () => {
  const source = { system: { activities: { dKHRCjJ8LBPCCF72: { consumption: { targets: [
    { type: "itemUses", value: "@item.uses.value - @item.level", target: "", scaling: { mode: "", formula: "" } }] } } } } };
  it("writes the same number as a gain, which the Core reads as a gain", () => {
    const plan = dataFixPlan(source, CONTENT["effulgent-spheres"].dataFixes);
    const [target] = plan.item["system.activities.dKHRCjJ8LBPCCF72.consumption.targets"];
    expect(target.value).toBe("-(@item.level - @item.uses.value)");
    // dnd5e's value for 0 spheres at level 6, before and after: 0 - 6 = -6 and -(6 - 0) = -6.
    expect(Roll_eval(target.value, { level: 6, value: 0 })).toBe(-6);
    expect(Roll_eval("@item.uses.value - @item.level", { level: 6, value: 0 })).toBe(-6);
    expect(Roll_eval(target.value, { level: 8, value: 2 })).toBe(-6);
    expect(plainCost("@item.uses.value - @item.level")).toBe(1);
    expect(isShort({ cost: plainCost("@item.uses.value - @item.level"), available: 0 })).toBe(true);
    expect(isShort({ cost: plainCost(target.value), available: 0 })).toBe(false);
  });
  it("does not touch a consumption edited by hand", () => {
    const edited = structuredClone(source);
    edited.system.activities.dKHRCjJ8LBPCCF72.consumption.targets[0].value = "1";
    expect(dataFixPlan(edited, CONTENT["effulgent-spheres"].dataFixes).item).not.toHaveProperty("system.activities.dKHRCjJ8LBPCCF72.consumption.targets");
  });
});

/** The two formulas are plain arithmetic once their terms are read. */
function Roll_eval(formula, { level, value }) {
  return Function(`return (${formula.replaceAll("@item.level", level).replaceAll("@item.uses.value", value)});`)();
}

describe("F8: an answer from a client is checked against the options the GM offered", () => {
  const offered = [
    { activity: "Item.a.Activity.b", resistType: "fire", resistEffect: "no9gAtdli0aOOueV" },
    { activity: "Item.a.Activity.b", resistType: "cold", resistEffect: "jool4VGnsBOI3AyP" }
  ];
  const answer = (over = {}) => ({ used: "Item.a.Activity.b", resistType: "cold", resistEffect: "jool4VGnsBOI3AyP", ...over });
  it("finds the option of an honest answer", () => {
    expect(matchingResistOption(answer(), offered)).toBe(offered[1]);
  });
  it("refuses an effect, a type or an activity that was not offered together", () => {
    expect(matchingResistOption(answer({ resistEffect: "BFluXbNH5nXNnzId" }), offered)).toBeNull();
    expect(matchingResistOption(answer({ resistType: "fire" }), offered)).toBeNull();
    expect(matchingResistOption(answer({ used: "Item.other.Activity.b" }), offered)).toBeNull();
    expect(matchingResistOption(answer({ used: null }), offered)).toBeNull();
  });
  it("refuses an answer with no effect, or when nothing was offered", () => {
    expect(matchingResistOption({ used: "Item.a.Activity.b" }, offered)).toBeNull();
    expect(matchingResistOption(null, offered)).toBeNull();
    expect(matchingResistOption(answer(), [])).toBeNull();
    expect(matchingResistOption(answer(), undefined)).toBeNull();
  });
});

describe("F8: a `resist` step with effects is for takesDamage alone", () => {
  const steps = [{ type: "use" }, { type: "resist", effects: { fire: ID } }];
  it("is refused at a hit window or together with another moment", () => {
    expect(validateEntry({ triggers: [{ on: "isHit", do: steps }] }).length).toBeGreaterThan(0);
    expect(validateEntry({ triggers: [{ on: ["takesDamage", "isHit"], do: steps }] }).length).toBeGreaterThan(0);
  });
});

describe("F8: the typed Resistance an activity gives", () => {
  const entry = CONTENT["effulgent-spheres"];
  it("is found for the declared activity, and for no other", () => {
    expect(typedResistEffects(entry, "DgArj81LsdVxGk2q")).toEqual(EFFECTS);
    expect(typedResistEffects(entry, "dKHRCjJ8LBPCCF72")).toBeNull();
  });
  it("is not found for an entry without it, nor for Hunter's Defense (a `resist` with no map)", () => {
    expect(typedResistEffects(null, "x")).toBeNull();
    expect(typedResistEffects({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "resist" }] }] }, "x")).toBeNull();
  });
});
