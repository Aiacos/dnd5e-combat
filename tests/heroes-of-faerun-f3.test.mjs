import { describe, it, expect } from "vitest";
import { usageCost } from "../module/scripts/core/turn/usage-cost.mjs";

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
