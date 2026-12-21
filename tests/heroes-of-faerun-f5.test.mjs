import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { normalize, holds } from "../module/scripts/core/engine/triggers.mjs";
import { passiveReductions } from "../module/scripts/core/damage/passive-reduction.mjs";
import { slotChoices, atSlotLevel } from "../module/scripts/core/spells/slot-choice.mjs";
import { rollBonusAnswers } from "../module/scripts/core/rolls/reroll.mjs";
import { helpReach } from "../module/scripts/core/rolls/roll-bonus-help.mjs";
import { freeCastApplies, freeCastErrors, freeCastLevel } from "../module/scripts/core/characters/free-cast.mjs";
import { emanationTargets } from "../module/scripts/core/monsters/emanation.mjs";
import { validateEmanation, validateSummon } from "../module/scripts/core/content/annex.mjs";
import { castCommand, planCommand } from "../module/scripts/core/summons/pilot.mjs";
import { casterEffectPlan, casterEffectsErrors } from "../module/scripts/core/spells/caster-effects.mjs";
import { castOptionErrors, castOptionOffered, onSpellSaveErrors, spellSaveApplies } from "../module/scripts/core/spells/spell-save-rules.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";
import { HEROES_OF_FAERUN } from "../module/scripts/content/heroes-of-faerun.mjs";

// Lot F5 (Heroes of Faerun), bricks 2, 1, 4 and 6, with synthetic data. Brick 2: a reduction of one's own damage with no window and no Reaction, once per turn, with synthetic data.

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

// Lot F5, brick 4: a failed d20 test made a success with the bearer's Reaction, for the bearer or an ally in one of its auras, while
// one of the item's effects is on it.
describe("F5 brick 4: the rule", () => {
  const rule = HEROES_OF_FAERUN["noble-scion"].rollBonus;
  const base = { activity: "KSFultiLXZv4LCeF", on: ["save"], succeed: true };
  const check = rb => validateEntry({ rollBonus: rb }, { facts: FACTS });
  it("Noble Scion is valid as shipped", () => {
    expect(validateEntry(HEROES_OF_FAERUN["noble-scion"], { facts: FACTS })).toEqual([]);
  });
  it("others: a range or an aura, never both", () => {
    expect(check({ ...base, others: { aura: "aura-of-protection", allies: true } })).toEqual([]);
    expect(check({ ...base, others: { range: 30, units: "ft" } })).toEqual([]);
    expect(check({ ...base, others: { aura: "aura-of-protection", range: 30, units: "ft" } }).join()).toMatch(/others/);
    expect(check({ ...base, others: { aura: "" } }).join()).toMatch(/others/);
  });
  it("reaction only with succeed; includeSelf only with others.allies; whileEffect a list of ids", () => {
    expect(check({ ...base, reaction: true })).toEqual([]);
    expect(check({ activity: base.activity, on: ["save"], reaction: true }).join()).toMatch(/reaction/);
    expect(check({ ...base, includeSelf: true }).join()).toMatch(/includeSelf/);
    expect(check({ ...base, whileEffect: ["short"] }).join()).toMatch(/whileEffect/);
    expect(check({ ...base, whileEffect: [] }).join()).toMatch(/whileEffect/);
  });
  it("answers the bearer's own roll with includeSelf, and an ally's roll", () => {
    expect(rollBonusAnswers(rule, { helping: false })).toBe(true);
    expect(rollBonusAnswers(rule, { helping: true })).toBe(true);
    expect(rollBonusAnswers({ ...rule, includeSelf: undefined }, { helping: false })).toBe(false);
  });
  it("reaches as far as the aura, and not at all without it", () => {
    expect(helpReach(rule.others, { radius: 10, units: "ft" })).toEqual({ range: 10, units: "ft" });
    expect(helpReach(rule.others, { radius: 30, units: "ft" })).toEqual({ range: 30, units: "ft" });
    expect(helpReach(rule.others, null)).toBe(null);
    expect(helpReach({ range: 60, units: "ft" })).toEqual({ range: 60, units: "ft" });
  });
});

describe("F5 brick 4: Alustriel's Mooncloak, Liberation", () => {
  it("is valid as shipped, a save against three conditions, paid with the Reaction, ending the spell", () => {
    const entry = HEROES_OF_FAERUN.mooncloak;
    expect(validateEntry(entry, { facts: FACTS })).toEqual([]);
    expect(entry.rollBonus).toMatchObject({ on: ["save"], statuses: ["frightened", "grappled", "restrained"], succeed: true, reaction: true });
    expect(entry.endsOnUse).toEqual(["u7YrWJiA4zbcZxIl", "95HbnfbFvxge1NHP"]);
  });
});

// Lot F5, brick 6: a free cast restricted to a closed list, a school, a class spell list, a casting time, at a level set by the
// character's level.
describe("F5 brick 6: free cast filters", () => {
  const mind = HEROES_OF_FAERUN["mind-magic"].freeCast;
  const genie = HEROES_OF_FAERUN["genie-magic"].freeCast;
  const spell = (over={}) => ({ isSpell: true, level: 1, activation: "action", identifier: "detect-magic", school: "div", ...over });
  it("both entries are valid as shipped; a bad key or level table is refused", () => {
    for ( const key of ["mind-magic", "genie-magic"] ) expect(validateEntry(HEROES_OF_FAERUN[key], { facts: FACTS })).toEqual([]);
    expect(freeCastErrors({ activity: mind.activity, maxLevel: 1, noMaterial: true }, "").length).toBe(1);
    expect(freeCastErrors({ activity: mind.activity, maxLevel: 1, level: { 11: 10 } }, "").length).toBe(1);
    expect(freeCastErrors({ activity: mind.activity, maxLevel: 1, spells: [] }, "").length).toBe(1);
  });
  it("Mind Magic: a Divination spell of the table only", () => {
    expect(freeCastApplies(mind, spell())).toBe(true);
    expect(freeCastApplies(mind, spell({ identifier: "command", school: "enc" }))).toBe(false);
    expect(freeCastApplies(mind, spell({ identifier: "augury", level: 2 }))).toBe(false);
  });
  it("Genie Magic: a level 1 spell of the Sorcerer list with a casting time of an action", () => {
    expect(freeCastApplies(genie, spell({ identifier: "magic-missile", school: "evo", onList: true }))).toBe(true);
    expect(freeCastApplies(genie, spell({ identifier: "cure-wounds", school: "abj", onList: false }))).toBe(false);
    expect(freeCastApplies(genie, spell({ identifier: "expeditious-retreat", activation: "bonus", onList: true }))).toBe(false);
    expect(freeCastApplies(genie, spell({ identifier: "shield", activation: "reaction", onList: true }))).toBe(false);
    expect(freeCastApplies(genie, spell({ identifier: "scorching-ray", level: 2, onList: true }))).toBe(false);
  });
  it("Genie Magic: cast at level 2 from character level 11, 3 from 17", () => {
    expect(freeCastLevel(genie, 10, 1)).toBe(null);
    expect(freeCastLevel(genie, 11, 1)).toBe(2);
    expect(freeCastLevel(genie, 16, 1)).toBe(2);
    expect(freeCastLevel(genie, 20, 1)).toBe(3);
    expect(freeCastLevel(mind, 20, 1)).toBe(null);
  });
});

describe("F5 brick 3a: emanation for allies, self, seen, or by choice", () => {
  const bearer = { token: "B", disposition: 1, radius: 30 };
  const c = (token, extra={}) => ({ token, disposition: 1, distance: 10, ...extra });
  const crowd = [c("B", { distance: 0 }), c("ally"), c("foe", { disposition: -1 }), c("neutral", { disposition: 0 }),
    c("unseen", { seen: false }), c("far", { distance: 40 })];
  it("allies, the bearer counted, only those the bearer sees", () => {
    expect(emanationTargets({ ...bearer, affects: "ally", self: true }, crowd)).toEqual(["B", "ally"]);
    expect(emanationTargets({ ...bearer, affects: "ally" }, crowd)).toEqual(["ally"]);
  });
  it("by choice: everyone reached, the bearer left out unless self", () => {
    expect(emanationTargets({ ...bearer, affects: "choice" }, crowd)).toEqual(["ally", "foe", "neutral"]);
  });
  it("the bearer out of play or the emanation inactive: nobody", () => {
    expect(emanationTargets({ ...bearer, affects: "ally", self: true }, [c("B", { distance: 0, out: true })])).toEqual([]);
    expect(emanationTargets({ ...bearer, affects: "ally", self: true, inactive: true }, crowd)).toEqual([]);
  });
  it("validates the new keys", () => {
    const errors = e => { const out = []; validateEmanation(e, "e", out); return out; };
    expect(errors({ on: "ownTurnStart", affects: "choice", self: true, seen: "bearer" })).toEqual([]);
    expect(errors({ on: "ownTurnStart", affects: "friends" }).join()).toMatch(/affects/);
    expect(errors({ on: "ownTurnStart", self: false }).join()).toMatch(/self/);
    expect(errors({ on: "ownTurnStart", seen: true }).join()).toMatch(/seen/);
  });
  it("Songal's Elemental Suffusion and Boon of the Bright Sun declare it", () => {
    expect(HEROES_OF_FAERUN["elemental-suffusion"].emanation).toMatchObject({ on: "ownTurnStart", affects: "choice" });
    expect(HEROES_OF_FAERUN["boon-of-the-bright-sun"].emanation).toMatchObject({ affects: "ally", self: true, seen: "bearer" });
  });
});

describe("F5 brick 3b: one caster effect chosen, the end on Incapacitated", () => {
  const A = "aaaaaaaaaaaaaaaa", B = "bbbbbbbbbbbbbbbb", X = "xxxxxxxxxxxxxxxx";
  it("reads a list (all) or a choice (one)", () => {
    expect(casterEffectPlan([A, B])).toEqual({ ids: [A, B], choose: false });
    expect(casterEffectPlan({ choose: [A, B] })).toEqual({ ids: [A, B], choose: true });
  });
  it("validates both forms, refuses a choice of one or an unknown key", () => {
    expect(casterEffectsErrors({ [X]: [A] }, "c")).toEqual([]);
    expect(casterEffectsErrors({ [X]: { choose: [A, B] } }, "c")).toEqual([]);
    expect(casterEffectsErrors({ [X]: { choose: [A] } }, "c").length).toBe(1);
    expect(casterEffectsErrors({ [X]: { choose: [A, B], all: true } }, "c").length).toBe(1);
    expect(casterEffectsErrors({ [X]: [] }, "c").length).toBe(1);
  });
  it("Elemental Suffusion chooses among the five effects it keeps from the targets; Bright Sun ends on Incapacitated", () => {
    const e = HEROES_OF_FAERUN["elemental-suffusion"];
    expect(e.casterEffects.GbTUQsgsSpSvAz4F.choose).toEqual(e.dropsEffects);
    expect(e.dropsEffects).toHaveLength(5);
    expect(HEROES_OF_FAERUN["boon-of-the-bright-sun"].endsWhen).toEqual({ incapacitated: "bearer" });
    expect(validateEntry(e, { facts: FACTS })).toEqual([]);
    expect(validateEntry(HEROES_OF_FAERUN["boon-of-the-bright-sun"], { facts: FACTS })).toEqual([]);
  });
});

describe("F5 brick 7: richer piloted commands (uses, moveCost, moveWith)", () => {
  const T = "c1:r2:t0";
  it("two uses per command: the second is free, the third pays a new command", () => {
    const blade = { uses: 2 };
    const cast = castCommand("use", T);
    const first = planCommand(cast, "use", "bonus", T, blade);
    expect(first).toEqual({ pay: null, next: { ...cast, used: 1 } });
    const second = planCommand(first.next, "use", "bonus", T, blade);
    expect(second.pay).toBeNull();
    expect(second.next.used).toBe(2);
    expect(planCommand(second.next, "use", "bonus", T, blade).pay).toBe("bonus");
    // the default stays one use (Spiritual Weapon)
    expect(planCommand(first.next, "use", "bonus", T).pay).toBe("bonus");
  });
  it("a move paid apart neither opens nor closes the command", () => {
    const spirits = { moveCost: "free" };
    const moved = planCommand(null, "move", "action", T, spirits);
    expect(moved).toEqual({ pay: "free", next: { turn: T, paid: false, move: false, used: 0 } });
    expect(planCommand(moved.next, "use", "action", T, spirits).pay).toBe("action");
    const cast = castCommand("use", T);
    expect(planCommand(cast, "move", "action", T, spirits)).toEqual({ pay: "free", next: cast });
    const used = planCommand(cast, "use", "action", T, spirits).next;
    expect(planCommand(used, "move", "action", T, spirits).pay).toBe("free");
  });
  it("validates uses, moveCost and moveWith", () => {
    const base = { cost: "bonus", distance: 60, units: "ft" };
    const errs = pilot => { const e = []; validateSummon({ initiative: "after", pilot }, "s", e); return e; };
    expect(errs({ ...base, uses: 2, moveCost: "free", moveWith: "caster" })).toEqual([]);
    expect(errs({ ...base, uses: 0 }).length).toBe(1);
    expect(errs({ ...base, uses: 1.5 }).length).toBe(1);
    expect(errs({ ...base, moveCost: "never" }).length).toBe(1);
    expect(errs({ ...base, moveWith: "ally" }).length).toBe(1);
  });
  it("Blade of Disaster and Conjure Constructs declare it; the rift's attack range is fixed to 5 feet", () => {
    expect(HEROES_OF_FAERUN["blade-of-disaster"].summon.pilot).toMatchObject({ cost: "bonus", distance: 60, onCast: "use", uses: 2 });
    expect(HEROES_OF_FAERUN["conjure-constructs"].summon.pilot).toMatchObject({ cost: "action", distance: 30, onCast: "use",
      moveCost: "free", moveWith: "caster" });
    expect(HEROES_OF_FAERUN["move-and-attack"].dataFixes).toEqual([{ path: "system.activities.QfW5WJg9cSudB0s3.range.value", from: "60", value: "5" }]);
    for ( const key of ["blade-of-disaster", "conjure-constructs", "move-and-attack"] ) expect(validateEntry(HEROES_OF_FAERUN[key], { facts: FACTS })).toEqual([]);
  });
});

describe("F5 brick 5: a failed save against my spell, an option as a spell is cast", () => {
  const absorb = { spells: ["counterspell"], on: "failedSave", use: "aaaaaaaaaaaaaaaa", target: "self" };
  const moon = { spells: ["moonbeam"], on: "failedSave", use: "bbbbbbbbbbbbbbbb", target: "creature", needsOption: true };

  it("plays on a failed save only, against a named spell", () => {
    expect(spellSaveApplies(absorb, { spell: "counterspell", feature: "f", failed: true })).toBe(true);
    expect(spellSaveApplies(absorb, { spell: "counterspell", feature: "f", failed: false })).toBe(false);
    expect(spellSaveApplies(absorb, { spell: "fireball", feature: "f", failed: true })).toBe(false);
    expect(spellSaveApplies(null, { spell: "counterspell", feature: "f", failed: true })).toBe(false);
  });

  it("needsOption: only a casting this very feature modified", () => {
    expect(spellSaveApplies(moon, { spell: "moonbeam", modifiedBy: "f", feature: "f", failed: true })).toBe(true);
    expect(spellSaveApplies(moon, { spell: "moonbeam", modifiedBy: null, feature: "f", failed: true })).toBe(false);
    expect(spellSaveApplies(moon, { spell: "moonbeam", modifiedBy: "g", feature: "f", failed: true })).toBe(false);
  });

  it("the question is asked with enough uses left, once per casting", () => {
    const option = { spells: ["moonbeam"], uses: 1 };
    expect(castOptionOffered(option, { spell: "moonbeam", usesLeft: 1 })).toBe(true);
    expect(castOptionOffered(option, { spell: "moonbeam", usesLeft: 0 })).toBe(false);
    expect(castOptionOffered(option, { spell: "moonbeam", usesLeft: 1, answered: true })).toBe(false);
    expect(castOptionOffered(option, { spell: "fireball", usesLeft: 1 })).toBe(false);
  });

  it("validates onSpellSave and castOption", () => {
    expect(onSpellSaveErrors(absorb, "")).toEqual([]);
    expect(onSpellSaveErrors(moon, "")).toEqual([]);
    for ( const bad of [{ ...absorb, on: "savedSave" }, { ...absorb, target: "ally" }, { ...absorb, spells: [] }, { ...absorb, use: "x" },
      { ...absorb, needsOption: false }, { ...absorb, extra: 1 }] ) expect(onSpellSaveErrors(bad, "")).toHaveLength(1);
    expect(castOptionErrors({ spells: ["moonbeam"], uses: 1, casterEffects: ["RhRODxlxbQEzToM4"] }, "")).toEqual([]);
    for ( const bad of [{ spells: ["moonbeam"], uses: 0 }, { spells: ["moonbeam"] }, { spells: ["moonbeam"], uses: 1, casterEffects: ["x"] }] ) {
      expect(castOptionErrors(bad, "")).toHaveLength(1);
    }
  });

  it("Absorb Spells and Blessing of Moonlight declare it; the enchantment is hidden and the healing is no longer a rider", () => {
    for ( const key of ["absorb-spells", "blessing-of-moonlight"] ) expect(validateEntry(HEROES_OF_FAERUN[key], { facts: FACTS })).toEqual([]);
    const profile = { _id: "o6CwVis7z1Mh7ul4", level: { min: null, max: null }, riders: { activity: ["TxIz1K69kM8dUXjh", "FnYEKLJErvGjffxh"], effect: [], item: [] } };
    const source = { system: { activities: { iQQJrCOfCTK75irU: { visibility: { level: {} }, effects: [profile] } } }, effects: [] };
    const plan = dataFixPlan(source, HEROES_OF_FAERUN["blessing-of-moonlight"].dataFixes);
    expect(plan.item).toEqual({ "system.activities.iQQJrCOfCTK75irU.visibility.level.max": 0,
      "system.activities.iQQJrCOfCTK75irU.effects": [{ ...profile, riders: { ...profile.riders, activity: ["TxIz1K69kM8dUXjh"] } }] });
  });
});
