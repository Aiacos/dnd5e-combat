import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { isRetaliation, spentThisTurn } from "../module/scripts/core/turn/once-per-turn.mjs";
import { select, normalize } from "../module/scripts/core/engine/triggers.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { HEROES_OF_FAERUN_F4 } from "../module/scripts/content/heroes-of-faerun-f4.mjs";

const FACTS = { "activity.isMelee": true, "target.within": () => true };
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
