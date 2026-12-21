/**
 * Heroes of Faerun lot F1, part A: four generic pieces of the engine (rules in `core/`, no Foundry).
 *  1. Sneak Attack dice keep the modifiers of the scale value ("9d6min3").
 *  2. A paid reroll with Advantage or Disadvantage replaces one d20 only.
 *  3. `oncePerTurn: "target"`: each target takes a bonus damage part once per turn.
 *  4. `regainOnShortRest` with a number of uses.
 */
import { describe, it, expect } from "vitest";
import { parseDice, diceFormula, settleStrikes, affordableStrikes } from "../module/scripts/core/characters/sneak.mjs";
import { paidReroll, rerollPick } from "../module/scripts/core/rolls/reroll.mjs";
import { oncePerTurnScope, takenThisTurn, markTargets } from "../module/scripts/core/damage/once-per-target.mjs";
import { validateRegainOnShortRest, shortRestRegains, spentAfterShortRest } from "../module/scripts/core/characters/rest-regain.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("Sneak Attack dice keep the scale value's modifiers", () => {
  it("reads the modifiers", () => {
    expect(parseDice("9d6min3")).toEqual({ number: 9, faces: 6, modifiers: "min3" });
    expect(parseDice(" 9d6 min3 ")).toEqual({ number: 9, faces: 6, modifiers: "min3" });
    expect(parseDice("4d6max5")).toEqual({ number: 4, faces: 6, modifiers: "max5" });
  });
  it("a plain formula has no modifiers key", () => {
    expect(parseDice("9d6")).toEqual({ number: 9, faces: 6 });
    expect("modifiers" in parseDice("9d6")).toBe(false);
  });
  it("what is not dice is refused", () => {
    expect(parseDice("@scale.rogue.sneak-attack")).toBe(null);
    expect(parseDice("9d6 + 2")).toBe(null);
    expect(parseDice("d6min3")).toBe(null);
    expect(parseDice("")).toBe(null);
  });
  it("the dice left after Cunning Strikes keep the modifiers, on that part only", () => {
    const dice = parseDice("9d6min3");
    const { dice: left } = settleStrikes(["trip"], affordableStrikes([{ key: "trip", cost: 1 }], dice.number), { dice: dice.number, max: 1 });
    expect(left).toBe(8);
    expect(diceFormula(dice, left)).toBe("8d6min3");
    expect(diceFormula(dice)).toBe("9d6min3");
    // without modifiers the part is the plain NdF it always was
    expect(diceFormula({ number: 3, faces: 6 })).toBe("3d6");
    expect(diceFormula({ number: 3, faces: 6 }, 2)).toBe("2d6");
  });
});

describe("a paid reroll replaces one d20, not the kept one", () => {
  it("picks the lowest d20, in either mode", () => {
    expect(rerollPick([14, 6])).toBe(1);
    expect(rerollPick([6, 14])).toBe(0);
    expect(rerollPick([9])).toBe(0);
    expect(rerollPick([9, 9])).toBe(0);
  });
  it("Advantage 14 and 6 (kept 14): the 6 is rerolled, the higher stays", () => {
    // new die 3: the kept die is still 14, the reroll changes nothing but the bonus
    expect(paidReroll({ values: [14, 6], mode: "advantage", d20: 14 }, 3, 5)).toMatchObject({ replaced: 6, kept: 14, delta: 0, added: 5 });
    // new die 18: it becomes the kept die
    expect(paidReroll({ values: [14, 6], mode: "advantage", d20: 14 }, 18, 5)).toMatchObject({ replaced: 6, kept: 18, delta: 4, added: 9 });
  });
  it("the old behaviour would have replaced the kept 14 by the new die: opposite", () => {
    const old = (kept, die, bonus) => die + bonus - kept;
    expect(old(14, 3, 5)).toBe(-6);
    expect(paidReroll({ values: [14, 6], mode: "advantage", d20: 14 }, 3, 5).added).toBe(5);
  });
  it("Disadvantage 14 and 6 (kept 6): the 6 is rerolled, the lower of the two is kept", () => {
    expect(paidReroll({ values: [14, 6], mode: "disadvantage", d20: 6 }, 18, 0)).toMatchObject({ replaced: 6, kept: 14, delta: 8, added: 8 });
    expect(paidReroll({ values: [14, 6], mode: "disadvantage", d20: 6 }, 2, 0)).toMatchObject({ replaced: 6, kept: 2, delta: -4, added: -4 });
  });
  it("a single d20 is replaced, bonus on top (what the reroll always did)", () => {
    expect(paidReroll({ d20: 7 }, 15, 3)).toMatchObject({ replaced: 7, kept: 15, delta: 8, added: 11 });
    expect(paidReroll({ values: [7], mode: null, d20: 7 }, 2, 0)).toMatchObject({ replaced: 7, kept: 2, delta: -5, added: -5 });
  });
  it("three d20s with Advantage (Elven Accuracy): the lowest is rerolled", () => {
    expect(paidReroll({ values: [12, 4, 17], mode: "advantage", d20: 17 }, 19, 0)).toMatchObject({ replaced: 4, kept: 19, delta: 2 });
  });
  it("the dice after the reroll are returned", () => {
    expect(paidReroll({ values: [14, 6], mode: "advantage", d20: 14 }, 18, 0).values).toEqual([14, 18]);
  });
});

describe("oncePerTurn: \"target\"", () => {
  const turn = "c1:1.0";
  it("the scopes", () => {
    expect(oncePerTurnScope(true)).toBe("attacker");
    expect(oncePerTurnScope("target")).toBe("target");
    expect(oncePerTurnScope(false)).toBe(null);
    expect(oncePerTurnScope("other")).toBe(null);
    expect(oncePerTurnScope(undefined)).toBe(null);
  });
  it("a first hit: nothing taken yet", () => expect(takenThisTurn(null, turn, "Token.a")).toBe(false));
  it("a second hit on the same target in the same turn: taken", () => {
    const mark = markTargets(null, turn, ["Token.a"]);
    expect(takenThisTurn(mark, turn, "Token.a")).toBe(true);
  });
  it("another target in the same turn: not taken", () => {
    const mark = markTargets(null, turn, ["Token.a"]);
    expect(takenThisTurn(mark, turn, "Token.b")).toBe(false);
    expect(markTargets(mark, turn, ["Token.b"]).targets).toEqual(["Token.a", "Token.b"]);
  });
  it("an Opportunity Attack on someone else's turn: another turn, not taken", () => {
    const mark = markTargets(null, turn, ["Token.a"]);
    expect(takenThisTurn(mark, "c1:1.1", "Token.a")).toBe(false);
    // and the mark starts again at that turn
    expect(markTargets(mark, "c1:1.1", ["Token.a"])).toEqual({ turn: "c1:1.1", targets: ["Token.a"] });
  });
  it("outside a combat there is no turn, so no limit", () => expect(takenThisTurn(markTargets(null, turn, ["Token.a"]), null, "Token.a")).toBe(false));
  it("two attackers with the feature count apart: each holds its own mark", () => {
    const first = markTargets(null, turn, ["Token.a"]);
    const second = null;   // the other attacker's flag
    expect(takenThisTurn(first, turn, "Token.a")).toBe(true);
    expect(takenThisTurn(second, turn, "Token.a")).toBe(false);
  });
  it("validated in a declaration: true or \"target\", with preDamageRoll only", () => {
    const decl = oncePerTurn => ({ triggers: [{ on: "preDamageRoll", oncePerTurn, do: [{ type: "damage", formula: "1d4", damageType: "psychic" }] }] });
    expect(validateEntry(decl(true))).toEqual([]);
    expect(validateEntry(decl("target"))).toEqual([]);
    expect(validateEntry(decl("attacker")).length).toBeGreaterThan(0);
    expect(validateEntry(decl(false)).length).toBeGreaterThan(0);
    const wrongMoment = { triggers: [{ on: "isHit", oncePerTurn: "target", do: [{ type: "damage", formula: "1d4", damageType: "psychic" }] }] };
    expect(validateEntry(wrongMoment).length).toBeGreaterThan(0);
  });
  it("Dreadful Strikes is limited per target", () => {
    expect(CONTENT["dreadful-strikes"].triggers[0].oncePerTurn).toBe("target");
    expect(validateEntry(CONTENT["dreadful-strikes"], { facts: { "activity.isWeapon": true } })).toEqual([]);
  });
  it("no other item changed to the target scope", () => {
    const scoped = Object.entries(CONTENT).filter(([, e]) => (e.triggers ?? []).some(t => t.oncePerTurn === "target")).map(([id]) => id);
    expect(scoped).toEqual(["dreadful-strikes", "frigid-explorer"]);
  });
});

describe("regainOnShortRest with a number", () => {
  it("the present form keeps its meaning: every spent use", () => {
    const regains = shortRestRegains([["bardic-inspiration"], []]);
    expect(regains.get("bardic-inspiration")).toBe(Infinity);
    expect(spentAfterShortRest(3, Infinity)).toBe(0);
    expect(CONTENT["font-of-inspiration"].regainOnShortRest).toEqual(["bardic-inspiration"]);
  });
  it("a number: that many uses come back, no more than were spent", () => {
    const regains = shortRestRegains([[{ item: "bloodthirst", uses: 1 }]]);
    expect(regains.get("bloodthirst")).toBe(1);
    expect(spentAfterShortRest(3, 1)).toBe(2);
    expect(spentAfterShortRest(1, 1)).toBe(0);
    expect(spentAfterShortRest(0, 1)).toBe(0);
    expect(spentAfterShortRest(1, 2)).toBe(0);
  });
  it("both forms in one list; an item named twice gets the most", () => {
    const regains = shortRestRegains([["a", { item: "b", uses: 2 }], [{ item: "b", uses: 1 }, { item: "a", uses: 1 }]]);
    expect(regains.get("a")).toBe(Infinity);
    expect(regains.get("b")).toBe(2);
    expect(shortRestRegains([[{ item: "c", uses: 1 }], [{ item: "c", uses: 3 }]]).get("c")).toBe(3);
    expect(shortRestRegains(null).size).toBe(0);
  });
  it("validation", () => {
    expect(validateRegainOnShortRest(["a"], "")).toEqual([]);
    expect(validateRegainOnShortRest([{ item: "a", uses: 1 }, "b"], "")).toEqual([]);
    for ( const bad of [[], "a", [""], [{ item: "a" }], [{ item: "a", uses: 0 }], [{ item: "a", uses: 1.5 }], [{ item: "a", uses: "1" }],
      [{ uses: 1 }], [{ item: "a", uses: 1, extra: true }], [["a"]], [null]] ) {
      expect(validateRegainOnShortRest(bad, "").length, JSON.stringify(bad)).toBe(1);
    }
    expect(validateEntry({ regainOnShortRest: [{ item: "bloodthirst", uses: 1 }] })).toEqual([]);
    expect(validateEntry({ regainOnShortRest: [{ item: "bloodthirst", uses: 0 }] })).toHaveLength(1);
  });
});
