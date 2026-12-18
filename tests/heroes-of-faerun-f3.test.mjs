import { describe, it, expect } from "vitest";
import { usageCost } from "../module/scripts/core/turn/usage-cost.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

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
