import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { isRetaliation, spentThisTurn } from "../module/scripts/core/turn/once-per-turn.mjs";
import { select, normalize } from "../module/scripts/core/engine/triggers.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { HEROES_OF_FAERUN_F4 } from "../module/scripts/content/heroes-of-faerun-f4.mjs";

const FACTS = { "activity.isMelee": true, "activity.id": true, "target.within": () => true };
const ID = "abcdefghijklmnop";
const problems = entry => validateEntry(entry, { facts: FACTS });

// Lot F4 of Heroes of Faerun, step 1: once per turn on a retaliation (Death Armor).

describe("F4: once per turn on a retaliation", () => {
  const retort = (extra = {}) => ({ triggers: [{ on: "isHit", via: "effect", fromEffect: ID, oncePerTurn: true,
    do: [{ type: "damage", to: "source", activity: ID }], ...extra }] });

  it("a retaliation (isHit, damage to the source) takes oncePerTurn: true", () => {
    expect(problems(retort())).toEqual([]);
  });
  it("a save retaliation takes it too", () => {
    expect(problems(retort({ do: [{ type: "save", to: "source", activity: ID }] }))).toEqual([]);
  });
  it("it refuses any other value", () => {
    expect(problems(retort({ oncePerTurn: "target" })).join()).toMatch(/oncePerTurn/);
    expect(problems(retort({ oncePerTurn: false })).join()).toMatch(/oncePerTurn/);
  });
  it("it refuses a declaration that does not answer the attacker", () => {
    expect(problems(retort({ do: [{ type: "halve" }] })).join()).toMatch(/oncePerTurn/);
    expect(problems(retort({ on: "isDamaged" })).join()).toMatch(/oncePerTurn/);
  });
  it("isRetaliation reads the declaration, not the mark", () => {
    expect(isRetaliation(normalize(retort().triggers[0]))).toBe(true);
    expect(isRetaliation(normalize({ on: ["isHit", "isDamaged"], do: [{ type: "damage", to: "source" }] }))).toBe(false);
    expect(isRetaliation(normalize({ on: "isHit", do: [{ type: "damage", formula: "1d4", damageType: "fire" }] }))).toBe(false);
  });
});

describe("F4: the turn mark", () => {
  it("is spent only by the same turn key", () => {
    expect(spentThisTurn("c1.2.0", "c1.2.0")).toBe(true);
    expect(spentThisTurn("c1.2.0", "c1.2.1")).toBe(false);
    expect(spentThisTurn("c1.2.0", "c2.2.0")).toBe(false);
  });
  it("has no turn outside a combat: never spent", () => {
    expect(spentThisTurn("c1.2.0", null)).toBe(false);
    expect(spentThisTurn(undefined, "c1.2.0")).toBe(false);
  });
});

describe("F4: Death Armor", () => {
  const entry = HEROES_OF_FAERUN_F4["death-armor"];
  it("is valid and reaches the content", () => {
    expect(problems(entry)).toEqual([]);
    expect(CONTENT["death-armor"].triggers[0].oncePerTurn).toBe(true);
  });
  it("answers a melee hit from the bearer's effect only", () => {
    const d = normalize({ ...entry.triggers[0], identifier: "death-armor" });
    expect(select([d], "isHit", { "activity.isMelee": true, "target.within": () => true })).toHaveLength(1);
    expect(select([d], "isHit", { "activity.isMelee": false, "target.within": () => true })).toHaveLength(0);
    expect(select([d], "isHit", { "activity.isMelee": true, "target.within": () => false })).toHaveLength(0);
  });
});

// Lot F4, step 2: the brick `afterItem` (core/items/after-item.mjs) and `pickTargets.max` as a formula.
import { validateAfterItem, afterItemMatches, afterItemRules, offeredActivities, needsUsedTarget, asksList, asksCreature } from "../module/scripts/core/items/after-item.mjs";

describe("F4: afterItem validation", () => {
  const rule = (extra = {}) => ({ items: ["second-wind"], offers: { [ID]: "picked" }, ...extra });
  it("accepts a rule and a list of rules", () => {
    expect(problems({ afterItem: rule() })).toEqual([]);
    expect(problems({ afterItem: [rule(), rule({ items: ["divine-smite"], offers: { [ID]: "usedTarget+creature" } })] })).toEqual([]);
    expect(problems({ afterItem: rule({ used: [ID], castTime: ["bonus", "action"], oncePerTurn: true }) })).toEqual([]);
  });
  it("refuses what is not a rule", () => {
    for ( const bad of [null, "x", [], {}, rule({ items: [] }), rule({ items: "second-wind" }), rule({ offers: {} }), rule({ offers: { [ID]: "everyone" } }),
      rule({ offers: { short: "self" } }), rule({ used: [] }), rule({ used: ["short"] }), rule({ castTime: "free" }), rule({ oncePerTurn: false }), rule({ extra: 1 }) ] ) {
      expect(validateAfterItem(bad).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
  it("is a key of the content schema, replaced by a later table", () => {
    expect(problems({ afterItem: rule() })).toEqual([]);
    expect(problems({ afterItem: 5 }).join()).toMatch(/afterItem/);
  });
});

describe("F4: afterItem matching", () => {
  const rule = { items: ["second-wind"], used: [ID], castTime: "bonus", offers: { [ID]: "picked", abcdefghijklmnoq: "self" } };
  it("matches the item, the activity and the activation used", () => {
    expect(afterItemMatches(rule, { id: "second-wind", activity: ID, castTime: "bonus" })).toBe(true);
  });
  it("does not match another item, another activity of it, or another activation", () => {
    expect(afterItemMatches(rule, { id: "tactical-mind", activity: ID, castTime: "bonus" })).toBe(false);
    expect(afterItemMatches(rule, { id: "second-wind", activity: "abcdefghijklmnoq", castTime: "bonus" })).toBe(false);
    expect(afterItemMatches(rule, { id: "second-wind", activity: ID, castTime: "action" })).toBe(false);
    expect(afterItemMatches(rule, null)).toBe(false);
  });
  it("without `used` or `castTime`, any activity and activation of the item match", () => {
    expect(afterItemMatches({ items: ["divine-smite"], offers: { [ID]: "self" } }, { id: "divine-smite", activity: null, castTime: null })).toBe(true);
  });
  it("lists the offers in order, and reads the target modes", () => {
    expect(offeredActivities(rule).map(([id]) => id)).toEqual([ID, "abcdefghijklmnoq"]);
    expect(afterItemRules(undefined)).toEqual([]);
    expect(afterItemRules(rule)).toHaveLength(1);
    expect(needsUsedTarget("usedTarget+picked")).toBe(true);
    expect(needsUsedTarget("self")).toBe(false);
    expect(asksList("picked")).toBe(true);
    expect(asksCreature("usedTarget+creature")).toBe(true);
    expect(asksCreature("picked")).toBe(false);
  });
});

describe("F4: pickTargets.max as a formula, and Group Recovery", () => {
  const pick = max => ({ pickTargets: { activities: [ID], radius: 30, units: "ft", max } });
  it("takes a whole number or a formula, refuses the rest", () => {
    expect(problems(pick(3))).toEqual([]);
    expect(problems(pick("max(1, @abilities.cha.mod)"))).toEqual([]);
    expect(problems(pick(0)).join()).toMatch(/max/);
    expect(problems(pick("  ")).join()).toMatch(/max/);
    expect(problems(pick(2.5)).join()).toMatch(/max/);
  });
  it("Group Recovery: valid, after Second Wind's healing only, keeps its F1 rule", () => {
    const entry = CONTENT["group-recovery"];
    expect(problems(HEROES_OF_FAERUN_F4["group-recovery"])).toEqual([]);
    expect(afterItemMatches(entry.afterItem, { id: "second-wind", activity: "zumaUC11cpntqme1", castTime: "bonus" })).toBe(true);
    expect(afterItemMatches(entry.afterItem, { id: "tactical-mind", activity: "zumaUC11cpntqme1", castTime: "bonus" })).toBe(false);
    expect(afterItemMatches(entry.afterItem, { id: "second-wind", activity: "otherActivity001", castTime: "bonus" })).toBe(false);
    expect(entry.effectEnds).toBeTruthy();
    expect(entry.pickTargets.self).toBeUndefined();
  });
});

describe("F4: Moon's Inspiration (Eclipse) and Elemental Smite", () => {
  it("are valid and reach the content", () => {
    expect(problems(HEROES_OF_FAERUN_F4["moons-inspiration"])).toEqual([]);
    expect(problems(HEROES_OF_FAERUN_F4["elemental-smite"])).toEqual([]);
    expect(CONTENT["moons-inspiration"].dataFixes).toHaveLength(3);
  });
  it("the Eclipse follows a Bonus Action Bardic Inspiration die only", () => {
    const rule = CONTENT["moons-inspiration"].afterItem;
    expect(afterItemMatches(rule, { id: "bardic-inspiration", activity: "dnd5eactivity000", castTime: "bonus" })).toBe(true);
    expect(afterItemMatches(rule, { id: "bardic-inspiration", activity: "ZVcQ7fRwFSESRA2N", castTime: "bonus" })).toBe(false);
    expect(afterItemMatches(rule, { id: "bardic-inspiration", activity: "dnd5eactivity000", castTime: "action" })).toBe(false);
  });
  it("Elemental Smite follows Divine Smite and offers its four activities", () => {
    const rule = CONTENT["elemental-smite"].afterItem;
    expect(afterItemMatches(rule, { id: "divine-smite", activity: null, castTime: "bonus" })).toBe(true);
    expect(afterItemMatches(rule, { id: "searing-smite", activity: null, castTime: "bonus" })).toBe(false);
    expect(Object.keys(rule.offers)).toHaveLength(4);
  });
});
