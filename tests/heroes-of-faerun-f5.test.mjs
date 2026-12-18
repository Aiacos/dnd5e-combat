import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { normalize, holds } from "../module/scripts/core/engine/triggers.mjs";
import { passiveReductions } from "../module/scripts/core/damage/passive-reduction.mjs";
import { slotChoices, atSlotLevel } from "../module/scripts/core/spells/slot-choice.mjs";
import { HEROES_OF_FAERUN } from "../module/scripts/content/heroes-of-faerun.mjs";

// Lot F5 (Heroes of Faerun), bricks 2 and 1, with synthetic data. Brick 2: a reduction of one's own damage with no window and no Reaction, once per turn, with synthetic data.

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

// Lot F5, brick 1: a reduction of one's own damage paid with a spell slot, one option per slot level.

describe("F5 brick 1: the slots offered", () => {
  const spells = { spell1: { value: 2, max: 4 }, spell2: { value: 0, max: 3 }, spell3: { value: 1, max: 3 }, spell4: { value: 1, max: 1 },
    pact: { value: 1, max: 2, level: 3 } };
  it("one per level still available, from the minimum, lowest first", () => {
    expect(slotChoices(spells, 1)).toEqual([{ key: "spell1", level: 1, left: 2 }, { key: "spell3", level: 3, left: 1 }, { key: "spell4", level: 4, left: 1 }]);
    expect(slotChoices(spells, 4)).toEqual([{ key: "spell4", level: 4, left: 1 }]);
  });
  it("a Pact Magic slot counts at its level when no spell slot of that level is left", () => {
    expect(slotChoices({ ...spells, spell3: { value: 0 } }, 3)).toEqual([{ key: "pact", level: 3, left: 1 }, { key: "spell4", level: 4, left: 1 }]);
  });
  it("nothing left from the minimum: no option", () => {
    expect(slotChoices({ spell1: { value: 3 }, spell3: { value: 0 } }, 4)).toEqual([]);
    expect(slotChoices(null, 1)).toEqual([]);
  });
  it("@level becomes the chosen level", () => {
    expect(atSlotLevel("5 * @level", 3)).toBe("5 * 3");
    expect(atSlotLevel("(@level)d6 + @attributes.spell.mod", 5)).toBe("(5)d6 + @attributes.spell.mod");
  });
});

describe("F5 brick 1: the declaration", () => {
  const facts = { ...FACTS, "self.hasEffect": true, "source.nearSelf": true };
  const slotted = (step={}) => ({ on: "takesDamage", do: [{ type: "reduce", formula: "5 * @level", slot: { min: 1 }, ...step }] });
  const check = d => validateEntry({ triggers: [d] }, { facts });
  it("accepts Song of Defense and Backlash as shipped", () => {
    expect(validateEntry(HEROES_OF_FAERUN["song-of-defense"], { facts })).toEqual([]);
    expect(validateEntry(HEROES_OF_FAERUN.backlash, { facts })).toEqual([]);
  });
  it("refuses a bad minimum, a bad cast id, or an unknown key", () => {
    expect(check(slotted({ slot: { min: 0 } })).join()).toMatch(/slot\.min/);
    expect(check(slotted({ slot: { min: 10 } })).join()).toMatch(/slot\.min/);
    expect(check(slotted({ slot: { min: 4, cast: "short" } })).join()).toMatch(/slot\.cast/);
    expect(check(slotted({ slot: { min: 1, level: 3 } })).join()).toMatch(/unknown key level/);
  });
  it("refuses a slot without a formula, and a follow-up without a slot or with an unknown fact", () => {
    expect(check({ on: "takesDamage", do: [{ type: "use" }, { type: "reduce", slot: { min: 1 } }] }).join()).toMatch(/with a formula/);
    expect(check({ on: "takesDamage", do: [{ type: "reduce", formula: "1d6", then: { activity: "esGwhPeVIw3C3DbG", target: "source", ask: true } }] }).join()).toMatch(/then: requires slot/);
    expect(check(slotted({ then: { activity: "esGwhPeVIw3C3DbG", target: "self", ask: true } })).join()).toMatch(/then:/);
    expect(check(slotted({ then: { activity: "esGwhPeVIw3C3DbG", target: "source", ask: true, if: { "source.unknownThing": 1 } } })).join()).toMatch(/unknown fact/);
  });
  it("a passive reduction cannot be paid with a slot", () => {
    expect(check({ on: "takesDamage", passive: true, do: [{ type: "reduce", formula: "1d4", slot: { min: 1 } }] }).join()).toMatch(/passive/);
  });
  it("Song of Defense holds only while the Bladesong is on", () => {
    const rule = HEROES_OF_FAERUN["song-of-defense"].triggers[0];
    expect(holds(rule.if, { "self.hasEffect": id => id === "bladesong" })).toBe(true);
    expect(holds(rule.if, { "self.hasEffect": () => false })).toBe(false);
  });
});
