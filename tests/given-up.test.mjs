import { describe, it, expect } from "vitest";
import { summonOutcome, teleportOutcome, closedRollWindow } from "../module/scripts/core/engine/given-up.mjs";

describe("a paid use given up where dnd5e only asks after the payment (issue #532, owner 2026-12-30)", () => {
  it("a summon whose creature was placed nowhere is erased; placed, it is applied", () => {
    expect(summonOutcome({ summons: true, placed: 0, card: true })).toBe("erase");
    expect(summonOutcome({ summons: true, placed: 1, card: true })).toBe("applied");
    expect(summonOutcome({ summons: true, placed: 3, card: true })).toBe("applied");
  });

  it("opposite: a placement handed over to another listener, or a use with no card, is not given up", () => {
    expect(summonOutcome({ summons: true, placed: null, card: true })).toBe("applied");
    expect(summonOutcome({ summons: true, placed: 0, card: false })).toBe("applied");
    expect(summonOutcome({ summons: false, placed: 0, card: true })).toBe("ignore");
  });

  it("a teleportation that was the whole use, its arrival not chosen: erased", () => {
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "utility" })).toBe("erase");
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "teleport" })).toBe("erase");
    expect(teleportOutcome({ done: true, onScene: true, card: true, type: "utility" })).toBe("applied");
  });

  it("opposite: a teleportation attached to a use that also rolls keeps its use", () => {
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "attack" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: true, card: true, type: "save" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: false, card: true, type: "utility" })).toBe("applied");
    expect(teleportOutcome({ done: false, onScene: true, card: false, type: "utility" })).toBe("applied");
  });

  it("the roll window of a fresh use closed by its user before any roll: erased", () => {
    expect(closedRollWindow({ action: true, pending: true })).toBe("erase");
  });

  it("opposite: a roll window the table's delay closes — the roll is made, the use stands", () => {
    expect(closedRollWindow({ action: true, pending: true, byDelay: true })).toBe("applied");
  });

  it("opposite: the damage window the engine opens after a hit or a failed save is never given up", () => {
    expect(closedRollWindow({ action: true, pending: true, engine: true })).toBe("ignore");
  });

  it("opposite: a window that rolled, an ability check, a use with nothing pending", () => {
    expect(closedRollWindow({ action: true, pending: true, rolled: true })).toBe("ignore");
    expect(closedRollWindow({ action: false, pending: true })).toBe("ignore");
    expect(closedRollWindow({ action: true, pending: false })).toBe("applied");
  });
});
