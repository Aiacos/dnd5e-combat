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
import { validateAfterItem, afterItemMatches, afterItemRules, offeredActivities, needsUsedTarget, asksList, asksCreature, costPaid, acceptedAnswer, whoAnswers, usedSince } from "../module/scripts/core/items/after-item.mjs";

describe("F4: afterItem validation", () => {
  const rule = (extra = {}) => ({ items: ["second-wind"], offers: { [ID]: "picked" }, ...extra });
  it("accepts a rule and a list of rules", () => {
    expect(problems({ afterItem: rule() })).toEqual([]);
    expect(problems({ afterItem: [rule(), rule({ items: ["divine-smite"], offers: { [ID]: "usedTarget+creature" } })] })).toEqual([]);
    expect(problems({ afterItem: rule({ used: [ID], castTime: ["bonus", "action"], places: [ID] }) })).toEqual([]);
  });
  it("refuses what is not a rule", () => {
    for ( const bad of [null, "x", [], {}, rule({ items: [] }), rule({ items: "second-wind" }), rule({ offers: {} }), rule({ offers: { [ID]: "everyone" } }),
      rule({ offers: { short: "self" } }), rule({ used: [] }), rule({ used: ["short"] }), rule({ castTime: "free" }), rule({ oncePerTurn: true }), rule({ places: ["abcdefghijklmnoq"] }), rule({ extra: 1 }) ] ) {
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
    const rule = CONTENT["moons-inspiration"].afterItem[0];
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

describe("F4: the cost really paid decides a rule that names an activation", () => {
  const rule = { items: ["bardic-inspiration"], used: [ID], castTime: "bonus", offers: { [ID]: "self" } };
  const spent = (before, after) => ({ before: { action: 1, bonus: 1, reaction: 1, ...before }, after: { action: 1, bonus: 1, reaction: 1, ...after } });
  it("reads the cost from the recorded spending", () => {
    expect(costPaid(spent({}, { bonus: 0 }))).toBe("bonus");
    expect(costPaid(spent({}, { action: 0 }))).toBe("action");
    expect(costPaid(spent({}, { reaction: 0 }))).toBe("reaction");
    expect(costPaid(spent({}, {}))).toBe("free");
    expect(costPaid(null)).toBeNull();
    expect(costPaid({ before: {} })).toBeNull();
  });
  // The engine writes no spending on the card for a free use (runtime/turn/turn.mjs), so "free" only comes from a recorded spending that took
  // nothing; a free use is NOT covered: it reads as no spending (null) and falls back to the declared activation.
  it("a die paid by another cost is not offered; out of a combat (or with no spending recorded) the declared activation counts", () => {
    const use = paid => ({ id: "bardic-inspiration", activity: ID, castTime: "bonus", paid });
    expect(afterItemMatches(rule, use("bonus"))).toBe(true);
    expect(afterItemMatches(rule, use("free"))).toBe(false);
    expect(afterItemMatches(rule, use("action"))).toBe(false);
    expect(afterItemMatches(rule, use(null))).toBe(true);
    expect(afterItemMatches(rule, use(undefined))).toBe(true);
  });
});

describe("F4: the GM believes an answer only when the activity was really used", () => {
  const WANTED = { item: "Actor.a.Item.i", activity: ID };
  const card = (id, activity = ID, item = WANTED.item) => ({ id, item, activity });
  it("needs a usage card of that activity of that item that the GM did not know before the question", () => {
    expect(usedSince([card("m1")], new Set(), WANTED)).toBe(true);
    expect(usedSince([card("m1")], new Set(["m1"]), WANTED)).toBe(false);
    expect(usedSince([], new Set(), WANTED)).toBe(false);
    expect(usedSince(null, new Set(), WANTED)).toBe(false);
  });
  it("a card of another activity (answering DAO after really using DJINN) or of another item does not count", () => {
    expect(usedSince([card("m1", "otherActivity00000")], new Set(), WANTED)).toBe(false);
    expect(usedSince([card("m1", ID, "Actor.a.Item.other")], new Set(), WANTED)).toBe(false);
    expect(usedSince([card("m1", "otherActivity00000"), card("m2")], new Set(["m2"]), WANTED)).toBe(false);
  });
});

describe("F4: the GM accepts only what it finds legitimate in a player's answer", () => {
  const OTHER = "abcdefghijklmnoq";
  const rule = { items: ["divine-smite"], offers: { [ID]: "usedTarget", [OTHER]: "usedTarget+picked" }, places: [ID] };
  const answer = (tokens, activity = ID) => ({ done: true, activity, tokens });
  const allowed = { self: null, used: "Scene.s.Token.target", others: new Set(["Scene.s.Token.a", "Scene.s.Token.b"]), limit: 1 };
  it("keeps the target of the item used, whatever else the answer names", () => {
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.target"]), allowed)).toEqual({ activity: ID, tokens: ["Scene.s.Token.target"] });
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.target", "Scene.s.Token.gm"]), allowed).tokens).toEqual(["Scene.s.Token.target"]);
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.elsewhere"]), allowed).tokens).toEqual([]);
  });
  it("keeps only the legitimate creatures of a list, no more than the limit, each once", () => {
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.a", "Scene.s.Token.b"]), allowed).tokens).toEqual(["Scene.s.Token.a"]);
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.a", "Scene.s.Token.a"]), { ...allowed, limit: 5 }).tokens).toEqual(["Scene.s.Token.a"]);
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.a", "Scene.s.Token.b"]), { ...allowed, limit: Infinity }).tokens).toHaveLength(2);
  });
  it("keeps the bearer for a self offer and nobody else", () => {
    expect(acceptedAnswer(rule, answer(["Scene.s.Token.me", "Scene.s.Token.target"]), { self: "Scene.s.Token.me" }).tokens).toEqual(["Scene.s.Token.me"]);
  });
  it("refuses an activity the rule does not place or does not offer, and an answer that did nothing", () => {
    expect(acceptedAnswer(rule, answer([], OTHER), allowed)).toBeNull();
    expect(acceptedAnswer(rule, answer([], "zzzzzzzzzzzzzzzz"), allowed)).toBeNull();
    expect(acceptedAnswer(rule, { done: false, activity: ID, tokens: [] }, allowed)).toBeNull();
    expect(acceptedAnswer(rule, null, allowed)).toBeNull();
    expect(acceptedAnswer(rule, { done: true, activity: ID, tokens: "x" }, allowed).tokens).toEqual([]);
    expect(acceptedAnswer({ ...rule, places: undefined }, answer([]), allowed)).toBeNull();
  });
});

describe("F4: who answers an offer", () => {
  it("the owner's player when another client is connected for the actor, else this client", () => {
    expect(whoAnswers("player", "gm")).toBe("player");
    expect(whoAnswers(null, "gm")).toBe("here");
    expect(whoAnswers("gm", "gm")).toBe("here");
  });
  it("after a player was asked and failed, nobody: the GM does not ask the question again (the use could be spent twice)", () => {
    expect(whoAnswers("player", "gm", true)).toBe("stop");
    expect(whoAnswers(null, "gm", true)).toBe("here");
  });
});

describe("F4 step 3: `strikes`, the creatures chosen get an attack by their Reaction", () => {
  const rule = { items: ["action-surge"], offers: { [ID]: "picked" }, strikes: [ID] };
  it("is a list of activities among the offers", () => {
    expect(validateAfterItem(rule)).toEqual([]);
    expect(validateAfterItem({ ...rule, strikes: ["abcdefghijklmnoq"] }).join()).toMatch(/strikes/);
    expect(validateAfterItem({ ...rule, strikes: [] }).join()).toMatch(/strikes/);
  });
  it("makes the GM accept the answer (the creatures it validated), like a rule that places", () => {
    const allowed = { others: new Set(["Scene.s.Token.a"]), limit: 1 };
    expect(acceptedAnswer(rule, { done: true, activity: ID, tokens: ["Scene.s.Token.a", "Scene.s.Token.enemy"] }, allowed)).toEqual({ activity: ID, tokens: ["Scene.s.Token.a"] });
    expect(acceptedAnswer({ ...rule, strikes: undefined }, { done: true, activity: ID, tokens: ["Scene.s.Token.a"] }, allowed)).toBeNull();
  });
});
