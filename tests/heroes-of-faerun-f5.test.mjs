import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { normalize, holds } from "../module/scripts/core/engine/triggers.mjs";
import { passiveReductions } from "../module/scripts/core/damage/passive-reduction.mjs";
import { HEROES_OF_FAERUN } from "../module/scripts/content/heroes-of-faerun.mjs";

// Lot F5 (Heroes of Faerun), brick 2: a reduction of one's own damage with no window and no Reaction, once per turn, with synthetic data.

const passive = (extra={}) => ({ on: "takesDamage", passive: true, oncePerTurn: true, do: [{ type: "reduce", formula: "1d4" }], ...extra });
// The facts the declarations below read (the adapter provides them, adapter/engine/facts.mjs).
const FACTS = Object.fromEntries(["activity.isSpell", "activity.hasProperty", "self.hasStatus"].map(k => [k, true]));
const without = (o, key) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
const errorsOf = declaration => validateEntry({ triggers: [declaration] }, { facts: FACTS });

describe("F5 brick 2: the declaration", () => {
  it("accepts a passive reduction on takesDamage, once per turn", () => {
    expect(errorsOf(passive())).toEqual([]);
    expect(errorsOf(without(passive(), "oncePerTurn"))).toEqual([]);
  });
  it("refuses it on another moment, with a use step, or without a formula", () => {
    expect(errorsOf(passive({ on: "isHit" })).join()).toMatch(/passive/);
    expect(errorsOf(passive({ do: [{ type: "use" }, { type: "reduce", formula: "1d4" }] })).join()).toMatch(/passive/);
    expect(errorsOf(passive({ do: [{ type: "reduce" }] })).join()).toMatch(/passive/);
  });
  it("keeps oncePerTurn on takesDamage for passive reductions only", () => {
    expect(errorsOf(without(passive(), "passive")).join()).toMatch(/oncePerTurn/);
    expect(errorsOf({ on: "preDamageRoll", oncePerTurn: true, do: [{ type: "damage", formula: "1d6", damageType: "fire" }] })).toEqual([]);
  });
});

describe("F5 brick 2: which passive reductions apply", () => {
  const fire = [{ type: "fire", value: 8 }];
  const d = (extra={}) => normalize(passive(extra), { name: "Spark", identifier: "spark" });

  it("a passive reduction applies once per turn; a spent one does not", () => {
    expect(passiveReductions([d()], fire)).toEqual([{ key: "passive-spark", name: "Spark", formula: "1d4", damageTypes: null, once: true }]);
    expect(passiveReductions([d()], fire, { spent: key => key === "passive-spark" })).toEqual([]);
  });
  it("without oncePerTurn the mark is not read", () => {
    expect(passiveReductions([d({ oncePerTurn: undefined })], fire, { spent: () => true })).toHaveLength(1);
  });
  it("a reaction (not passive) is left to the window; healing or other types are not reduced", () => {
    expect(passiveReductions([d({ passive: undefined })], fire)).toEqual([]);
    expect(passiveReductions([d()], [{ type: "healing", value: 5 }])).toEqual([]);
    expect(passiveReductions([d({ damageTypes: ["cold"] })], fire)).toEqual([]);
  });
});

describe("F5 brick 2: Spellfire Spark's condition", () => {
  const rule = HEROES_OF_FAERUN["spellfire-spark"].triggers[0];
  const facts = ({ spell=false, magical=false, statuses=[] }={}) => ({
    "activity.isSpell": spell,
    "activity.hasProperty": id => magical && (id === "mgc"),
    "self.hasStatus": list => [list].flat().some(s => statuses.includes(s))
  });

  it("is valid content", () => {
    expect(validateEntry(HEROES_OF_FAERUN["spellfire-spark"], { facts: FACTS })).toEqual([]);
  });
  it("holds for a spell or a magical item, not for a plain weapon", () => {
    expect(holds(rule.if, facts({ spell: true }))).toBe(true);
    expect(holds(rule.if, facts({ magical: true }))).toBe(true);
    expect(holds(rule.if, facts())).toBe(false);
  });
  it("does not hold while Incapacitated, or under a condition that includes it", () => {
    expect(holds(rule.if, facts({ spell: true, statuses: ["incapacitated"] }))).toBe(false);
    expect(holds(rule.if, facts({ spell: true, statuses: ["stunned"] }))).toBe(false);
    expect(holds(rule.if, facts({ spell: true, statuses: ["prone"] }))).toBe(true);
  });
});
