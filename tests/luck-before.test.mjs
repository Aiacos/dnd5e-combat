/**
 * #468: Lucky before the die — which roll windows offer the Luck Point, which button of dnd5e it stands for, and the offer after the
 * roll left out for a roll that already has the point. And the point given back when a requested roll is not the one that counts.
 */
import { describe, it, expect } from "vitest";
import {
  luckKindOf, luckChoice, luckOffered, luckAlreadySpent, rollLost, luckDue, spentAfterReturn
} from "../module/scripts/core/rolls/luck-before.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const LUCKY = CONTENT.lucky.rollBonus;

describe("luckKindOf (#468)", () => {
  it("reads the kind of roll from dnd5e's hook names", () => {
    expect(luckKindOf(["attack", "d20Test", ""])).toBe("attack");
    expect(luckKindOf(["SavingThrow", "d20Test", ""])).toBe("save");
    expect(luckKindOf(["AbilityCheck", "d20Test", ""])).toBe("check");
    expect(luckKindOf(["skill", "abilityCheck", "d20Test", ""])).toBe("check");
    expect(luckKindOf(["tool", "abilityCheck", "d20Test", ""])).toBe("check");
  });
  it("leaves out Initiative, a death save and a Concentration save", () => {
    expect(luckKindOf(["initiativeDialog", "abilityCheck", "d20Test", ""])).toBe(null);
    expect(luckKindOf(["deathSave", "SavingThrow", "d20Test", ""])).toBe(null);
    expect(luckKindOf(["concentration", "SavingThrow", "d20Test", ""])).toBe(null);
  });
  it("answers nothing for a roll it does not know", () => {
    expect(luckKindOf(["damage", ""])).toBe(null);
    expect(luckKindOf([])).toBe(null);
    expect(luckKindOf(undefined)).toBe(null);
  });
});

describe("luckChoice (#468)", () => {
  const roll = options => ({ parts: [], options });
  const ADVANTAGE = { action: "advantage", cancels: false };
  const CANCELS = { action: "normal", cancels: true };
  it("a plain roll gets Advantage", () => {
    expect(luckChoice({ rolls: [roll({})] })).toEqual(ADVANTAGE);
    expect(luckChoice({ rolls: [{ parts: [] }] })).toEqual(ADVANTAGE);
    expect(luckChoice({ rolls: [roll({ advantageMode: 0 })] })).toEqual(ADVANTAGE);
  });
  it("a roll with Disadvantage becomes a normal roll", () => {
    expect(luckChoice({ rolls: [roll({ disadvantage: true })] })).toEqual(CANCELS);
    expect(luckChoice({ rolls: [roll({ advantageMode: -1 })] })).toEqual(CANCELS);
  });
  it("offers nothing on a roll with Advantage, or with both", () => {
    expect(luckChoice({ rolls: [roll({ advantage: true })] })).toBe(null);
    expect(luckChoice({ rolls: [roll({ advantageMode: 1 })] })).toBe(null);
    expect(luckChoice({ rolls: [roll({ advantage: true, disadvantage: true })] })).toBe(null);
  });
  it("sees both when they stand on the whole configuration, and dnd5e's mode only says « normal »", () => {
    expect(luckChoice({ advantage: true, disadvantage: true, rolls: [roll({ advantageMode: 0 })] })).toBe(null);
    expect(luckChoice({ advantage: true, rolls: [roll({ advantageMode: 0, disadvantage: true })] })).toBe(null);
    expect(luckChoice({ disadvantage: true, rolls: [roll({ advantageMode: -1 })] })).toEqual(CANCELS);
  });
  it("the mode set on the roll wins over its flags, as in dnd5e", () => {
    expect(luckChoice({ rolls: [roll({ advantageMode: 1, disadvantage: true })] })).toBe(null);
    expect(luckChoice({ rolls: [roll({ advantageMode: -1, advantage: true })] })).toEqual(CANCELS);
  });
  it("reads every roll of the window", () => {
    expect(luckChoice({ rolls: [roll({}), roll({ disadvantage: true })] })).toEqual(CANCELS);
    expect(luckChoice({ rolls: [roll({ advantage: true }), roll({ disadvantage: true })] })).toBe(null);
  });
  it("the default button imposed on the window wins over the rolls", () => {
    expect(luckChoice({ rolls: [roll({})] }, "advantage")).toBe(null);
    expect(luckChoice({ rolls: [roll({})] }, "disadvantage")).toEqual(CANCELS);
    expect(luckChoice({ rolls: [roll({ disadvantage: true })] }, "normal")).toEqual(ADVANTAGE);
  });
  it("offers nothing on a foretold d20 (Portent)", () => {
    expect(luckChoice({ rolls: [roll({ minimum: 7, maximum: 7 })] })).toBe(null);
  });
});

describe("luckOffered (#468)", () => {
  it("the Lucky feat, on the rolls it names, while a point is left", () => {
    for ( const kind of ["attack", "save", "check"] ) expect(luckOffered(LUCKY, kind, 2)).toBe(true);
    expect(luckOffered(LUCKY, "initiative", 2)).toBe(false);
    expect(luckOffered(LUCKY, "save", 0)).toBe(false);
  });
  it("not a rule for another creature's roll, nor a rule without `luck`", () => {
    expect(luckOffered({ ...LUCKY, others: { range: 5 } }, "save", 2)).toBe(false);
    expect(luckOffered({ on: ["save"] }, "save", 2)).toBe(false);
    expect(luckOffered(undefined, "save", 2)).toBe(false);
  });
});

describe("luckAlreadySpent (#468)", () => {
  it("a roll made with a Luck Point leaves out Lucky after the roll, and no other rule", () => {
    expect(luckAlreadySpent(LUCKY, { lucky: true })).toBe(true);
    expect(luckAlreadySpent({ on: ["attack"] }, { lucky: true })).toBe(false);
    expect(luckAlreadySpent({ on: ["save"], luck: true }, { lucky: true, helping: true })).toBe(false);
  });
  it("any other roll leaves out nothing", () => {
    expect(luckAlreadySpent(LUCKY)).toBe(false);
    expect(luckAlreadySpent(LUCKY, { lucky: false })).toBe(false);
  });
});

describe("rollLost (#468)", () => {
  it("another roll that still exists holds the line: lost", () => {
    expect(rollLost("lucky", { result: "gm", exists: true })).toBe(true);
  });
  it("the request was closed before the roll came: lost", () => {
    expect(rollLost("lucky", { closed: true })).toBe(true);
    expect(rollLost("lucky", { closed: true, result: "gm", exists: true })).toBe(true);
  });
  it("the roll the line holds counts, even when the request is closed afterwards", () => {
    expect(rollLost("lucky", { result: "lucky", exists: true })).toBe(false);
    expect(rollLost("lucky", { closed: true, result: "lucky", exists: true })).toBe(false);
  });
  it("an open request whose line waits is not decided: nothing on it, or a roll deleted from the chat", () => {
    expect(rollLost("lucky")).toBe(false);
    expect(rollLost("lucky", { result: "gone", exists: false })).toBe(false);
  });
});

describe("luckDue (#468)", () => {
  const paid = { luckSpent: { roll: "a", activity: "Actor.x.Item.y.Activity.z" } };
  it("a point paid for a lost roll is due", () => {
    expect(luckDue([undefined, {}, paid], () => true)).toEqual([paid.luckSpent]);
  });
  it("not while the payment is not in the chat, nor for a roll that counts", () => {
    expect(luckDue([undefined, {}], () => true)).toEqual([]);
    expect(luckDue([paid], () => false)).toEqual([]);
  });
  it("not twice: the line that says it came back settles that roll, and no other", () => {
    const other = { luckSpent: { roll: "b", activity: "Actor.x.Item.y.Activity.z" } };
    expect(luckDue([paid, { luckReturned: "a" }], () => true)).toEqual([]);
    expect(luckDue([paid, other, { luckReturned: "a" }], () => true)).toEqual([other.luckSpent]);
  });
  it("not twice either once that line is deleted: the payment carries the mark", () => {
    expect(luckDue([{ ...paid, luckReturned: "a" }], () => true)).toEqual([]);
  });
  it("two characters on one request: only the one whose roll does not count", () => {
    const other = { luckSpent: { roll: "b", activity: "Actor.w.Item.y.Activity.z" } };
    expect(luckDue([paid, other], roll => roll === "b")).toEqual([other.luckSpent]);
  });
});

describe("spentAfterReturn (#468)", () => {
  it("one use comes back, or what the activity cost, never below 0", () => {
    expect(spentAfterReturn(2, "1")).toBe(1);
    expect(spentAfterReturn(2, "")).toBe(1);
    expect(spentAfterReturn(1, "2")).toBe(0);
  });
  it("nothing spent, nothing to give back", () => {
    expect(spentAfterReturn(0, "1")).toBe(null);
    expect(spentAfterReturn(undefined, "1")).toBe(null);
  });
});
