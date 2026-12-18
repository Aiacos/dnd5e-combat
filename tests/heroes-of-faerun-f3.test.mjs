import { describe, it, expect } from "vitest";
import { usageCost } from "../module/scripts/core/turn/usage-cost.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { MOMENTS } from "../module/scripts/core/engine/triggers.mjs";

const FACTS = { "activity.isAttack": true, "damage.hasType": () => true, "usage.cost": () => true, "self.onOwnTurn": true, "source.bloodied": true, "target.allied": true };
const ID = "abcdefghijklmnop";
const problems = entry => validateEntry(entry, { facts: FACTS });

// Lot F3 (Heroes of Faerun feats, boons and items): the pure rules of the new or corrected bricks, with synthetic data.

describe("F3: what a use really cost, for « as part of the Attack action » conditions", () => {
  it("an ordinary attack costs what its activity says", () => {
    expect(usageCost({ cost: "action" })).toBe("action");
    expect(usageCost({ cost: "reaction" })).toBe("reaction");
    expect(usageCost({ cost: "bonus" })).toBe("bonus");
  });
  it("an off-hand attack of the Attack action costs a bonus action", () => {
    expect(usageCost({ cost: "action", offhand: true })).toBe("bonus");
    expect(usageCost({ cost: null, offhand: true })).toBe("bonus");
  });
  it("the Nick mastery makes the off-hand attack part of the Attack action again", () => {
    expect(usageCost({ cost: "action", offhand: true, nick: true })).toBe("action");
  });
  it("an off-hand flag changes nothing for a use that was not an action", () => {
    expect(usageCost({ cost: "reaction", offhand: true })).toBe("reaction");
  });
  it("no known cost stays unknown", () => {
    expect(usageCost()).toBe(null);
    expect(usageCost({ nick: true })).toBe(null);
  });
});

describe("F3: a silent declaration plays without a window, and only where nothing is a choice", () => {
  const use = { type: "use", activity: ID, target: "self", free: true };
  const silent = (extra = {}) => ({ triggers: [{ on: "dealsDamage", free: true, silent: true, do: [use], ...extra }] });

  it("a free use on the creature itself, after damage, is valid", () => {
    expect(problems(silent())).toEqual([]);
  });
  it("it is also valid when another creature drops in sight", () => {
    expect(problems(silent({ on: "seesDrop" }))).toEqual([]);
  });
  it("it needs the declaration to be free", () => {
    expect(problems(silent({ free: undefined })).join()).toMatch(/silent/);
  });
  it("it refuses a moment where the player decides something", () => {
    expect(problems(silent({ on: "isHit" })).join()).toMatch(/silent/);
  });
  it("it refuses a use on another creature or one that is not free", () => {
    expect(problems(silent({ do: [{ ...use, target: "source" }] })).join()).toMatch(/silent/);
    expect(problems(silent({ do: [{ type: "use", activity: ID, target: "self" }] })).join()).toMatch(/silent/);
  });
  it("it refuses anything but the value true", () => {
    expect(problems(silent({ silent: "yes" })).join()).toMatch(/silent/);
  });
});

describe("F3: a creature dropping to 0 near the reactor, seen or not", () => {
  const use = { type: "use", activity: ID, target: "self" };
  it("the moment exists and a declaration may use it with the distance and camp facts", () => {
    expect(MOMENTS.dropsNear).toBeTruthy();
    expect(problems({ triggers: [{ on: "dropsNear", if: { "target.allied": false }, do: [use] }] })).toEqual([]);
  });
  it("it is a different moment from the one that needs sight", () => {
    expect(MOMENTS.seesDrop).toBeTruthy();
    expect(Object.keys(MOMENTS).filter(m => /drop/i.test(m)).sort()).toEqual(["dropsNear", "seesDrop"]);
  });
});

describe("F3: standing up with the Reaction only for a creature that can move", () => {
  it("accepts true, \"moving\" and nothing else", () => {
    expect(problems({ standsWithReaction: true })).toEqual([]);
    expect(problems({ standsWithReaction: "moving" })).toEqual([]);
    expect(problems({ standsWithReaction: "yes" }).join()).toMatch(/standsWithReaction/);
    expect(problems({ standsWithReaction: false }).join()).toMatch(/standsWithReaction/);
  });
});

describe("F3: a ward against conditions from any source", () => {
  it("a ward without creature types is valid, an empty list of types is not", () => {
    expect(problems({ wardsConditions: { statuses: ["charmed", "frightened"] } })).toEqual([]);
    expect(problems({ wardsConditions: { types: ["fiend"], statuses: ["charmed"] } })).toEqual([]);
    expect(problems({ wardsConditions: { types: [], statuses: ["charmed"] } }).join()).toMatch(/wardsConditions/);
    expect(problems({ wardsConditions: { types: ["fiend"] } }).join()).toMatch(/wardsConditions/);
  });
});

describe("F3: a carried light that takes no hand, or shines only while worn", () => {
  const light = extra => ({ carriedLight: { bright: 20, dim: 40, units: "ft", ...extra } });
  it("accepts hands: false and worn: true", () => {
    expect(problems(light({ hands: false }))).toEqual([]);
    expect(problems(light({ hands: false, worn: true }))).toEqual([]);
  });
  it("refuses any other value", () => {
    expect(problems(light({ hands: true })).join()).toMatch(/hands/);
    expect(problems(light({ worn: false })).join()).toMatch(/worn/);
  });
});

describe("F3: a summon that arrives awake", () => {
  const summon = extra => ({ summon: { initiative: "after", vanishesAtZero: true, ...extra } });
  it("accepts wakes: true and refuses anything else", () => {
    expect(problems(summon({ wakes: true }))).toEqual([]);
    expect(problems(summon({ wakes: false })).join()).toMatch(/wakes/);
  });
});

describe("F3: the weapon of a reaction attack, chosen by the player", () => {
  const strike = step => ({ triggers: [{ on: "isHit", do: [{ type: "use", target: "source", weapon: true, ...step }] }] });
  it("accepts choose: true with a weapon attack", () => {
    expect(problems(strike({ choose: true }))).toEqual([]);
  });
  it("refuses it without the weapon attack or with another value", () => {
    expect(problems({ triggers: [{ on: "isHit", do: [{ type: "use", target: "source", activity: ID, choose: true }] }] }).join()).toMatch(/choose/);
    expect(problems(strike({ choose: false })).join()).toMatch(/choose/);
  });
});
