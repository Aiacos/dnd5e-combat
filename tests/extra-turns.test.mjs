import { describe, expect, it } from "vitest";
import { holdsTheTurn, nextExtraTurn, turnKey, movedForward, validateExtraTurns } from "../module/scripts/core/turn/extra-turns.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

describe("extraTurns: turns in a row (Time Stop)", () => {
  it("the tracker moved forward: a later round, or a later turn of the same round", () => {
    expect(movedForward({ round: 1, turn: 0 }, { round: 1, turn: 1 })).toBe(true);
    expect(movedForward({ round: 1, turn: 3 }, { round: 2, turn: 0 })).toBe(true);
    expect(movedForward({ round: 2, turn: 0 }, { round: 1, turn: 3 })).toBe(false);
    expect(movedForward({ round: 1, turn: 1 }, { round: 1, turn: 1 })).toBe(false);
    expect(movedForward(null, { round: 1, turn: 0 })).toBe(false);
  });

  it("\"next turn\" is held while turns are left, in this combat", () => {
    const state = { combat: "c1", left: 2 };
    expect(holdsTheTurn(state, { combat: "c1", direction: 1 })).toBe(true);
    expect(holdsTheTurn(state, { combat: "c2", direction: 1 })).toBe(false);
    expect(holdsTheTurn({ combat: "c1", left: 0 }, { combat: "c1", direction: 1 })).toBe(false);
    expect(holdsTheTurn(null, { combat: "c1", direction: 1 })).toBe(false);
  });

  it("the GM setting the turn by hand, or going back, always goes through", () => {
    const state = { combat: "c1", left: 2 };
    expect(holdsTheTurn(state, { combat: "c1", direction: -1 })).toBe(false);
    expect(holdsTheTurn(state, { combat: "c1", direction: undefined })).toBe(false);
  });

  it("a defeated caster takes no more turns", () => {
    expect(holdsTheTurn({ combat: "c1", left: 2 }, { combat: "c1", direction: 1, defeated: true })).toBe(false);
  });

  it("each turn taken leaves one fewer and has the next rank", () => {
    const first = nextExtraTurn({ combat: "c1", left: 3, taken: 0, item: "Time Stop" });
    expect(first).toEqual({ combat: "c1", left: 2, taken: 1, item: "Time Stop" });
    expect(nextExtraTurn(first)).toMatchObject({ left: 1, taken: 2 });
    expect(nextExtraTurn({ combat: "c1", left: 1 })).toMatchObject({ left: 0, taken: 1 });
  });

  it("a turn in a row is a new turn of play although the tracker has not moved", () => {
    const at = { round: 2, turn: 1 };
    expect(turnKey("c1", at)).toBe("c1.2.1");
    expect(turnKey("c1", { ...at, extra: 0 })).toBe("c1.2.1");
    expect(turnKey("c1", { ...at, extra: 1 })).toBe("c1.2.1+1");
    expect(turnKey("c1", { ...at, extra: 2 })).not.toBe(turnKey("c1", { ...at, extra: 1 }));
  });

  it("the key is validated, and Time Stop declares it", () => {
    expect(CONTENT["time-stop"]?.extraTurns).toEqual({ formula: "1d4 + 1" });
    expect(validateExtraTurns({ formula: "1d4 + 1" }, "")).toEqual([]);
    expect(validateExtraTurns({ formula: "" }, "")).toHaveLength(1);
    expect(validateEntry({ extraTurns: { formula: "1d4 + 1", free: true } })).not.toEqual([]);
  });
});
