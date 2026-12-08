import { describe, it, expect } from "vitest";
import { followBlocker, blockerKey, followHolds } from "../module/scripts/core/movement/follow.mjs";

describe("who can follow (§656)", () => {
  it("a creature that can move follows", () => {
    expect(followBlocker({ statuses: [], speed: 30 })).toBe(null);
    expect(followBlocker({})).toBe(null);
  });

  it("death comes first", () => {
    expect(followBlocker({ dead: true, noMovement: true, statuses: ["unconscious"] })).toEqual({ key: "dead" });
  });

  it("dnd5e's noMovement names the condition, the most telling first", () => {
    expect(followBlocker({ noMovement: true, statuses: ["prone", "incapacitated", "unconscious"] })).toEqual({ key: "condition", status: "unconscious" });
    expect(followBlocker({ noMovement: true, statuses: ["grappled", "paralyzed"] })).toEqual({ key: "condition", status: "paralyzed" });
    expect(followBlocker({ noMovement: true, statuses: ["restrained"] })).toEqual({ key: "condition", status: "restrained" });
    expect(followBlocker({ noMovement: true, statuses: ["exhaustion"] })).toEqual({ key: "noMovement" });
  });

  it("Incapacitated alone or Stunned without noMovement (2024 rules): no Speed 0, the creature follows", () => {
    expect(followBlocker({ statuses: ["incapacitated"], speed: 30 })).toBe(null);
    expect(followBlocker({ statuses: ["stunned", "incapacitated"], speed: 30 })).toBe(null);
  });

  it("a Speed of 0 in every movement type blocks; an unknown speed does not", () => {
    expect(followBlocker({ speed: 0 })).toEqual({ key: "noSpeed" });
    expect(followBlocker({ speed: null })).toBe(null);
  });

  it("an order holds while nothing blocks, or while the blocker is the one forced", () => {
    const out = followBlocker({ noMovement: true, statuses: ["unconscious"] });
    expect(blockerKey(out)).toBe("condition:unconscious");
    expect(blockerKey(null)).toBe(null);
    expect(followHolds(null)).toBe(true);
    expect(followHolds(out)).toBe(false);
    expect(followHolds(out, ["condition:unconscious"])).toBe(true);
    expect(followHolds({ key: "dead" }, ["condition:unconscious"])).toBe(false);
  });
});
