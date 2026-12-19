import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { validateAfterCast } from "../module/scripts/core/spells/after-cast.mjs";
import { isReplayUsage } from "../module/scripts/core/effects/endings.mjs";
import { slotLevelSpent, slotLevelOfKey, dieSizes, countsFor, healingFormula, bestCarried } from "../module/scripts/core/spells/effect-hit-dice.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const ID = "abcdefghijklmnop";
// Lot F8 of Heroes of Faerun, spell 3: Simbul's Synostodweomer.

describe("F8: the spell slot a card really spent", () => {
  it("reads the level of the slot whose value went down", () => {
    expect(slotLevelSpent([{ keyPath: "system.spells.spell5.value", delta: -1 }])).toBe(5);
    expect(slotLevelSpent([{ keyPath: "system.spells.spell3.spent", delta: 1 }])).toBe(3);
  });
  it("reads a Pact Magic slot at the level of the pact", () => {
    expect(slotLevelSpent([{ keyPath: "system.spells.pact.value", delta: -1 }], 4)).toBe(4);
    expect(slotLevelSpent([{ keyPath: "system.spells.pact.value", delta: -1 }], 0)).toBeNull();
  });
  it("reads nothing when no slot was spent: a cantrip, a ritual, a scroll, a free cast, a slot given back", () => {
    expect(slotLevelSpent(null)).toBeNull();
    expect(slotLevelSpent([])).toBeNull();
    expect(slotLevelSpent([{ keyPath: "system.uses.spent", delta: 1 }])).toBeNull();
    expect(slotLevelSpent([{ keyPath: "system.spells.spell2.value", delta: 1 }])).toBeNull();
  });
});

describe("F8: the slot the Core spends itself (a smite, a readied spell)", () => {
  it("reads the level a slot key names", () => {
    expect(slotLevelOfKey("spell1")).toBe(1);
    expect(slotLevelOfKey("spell9")).toBe(9);
    expect(slotLevelOfKey("pact", 3)).toBe(3);
  });
  it("reads nothing for a pact with no level, or a key that is no slot", () => {
    expect(slotLevelOfKey("pact", 0)).toBeNull();
    expect(slotLevelOfKey("spell0")).toBeNull();
    expect(slotLevelOfKey("uses")).toBeNull();
    expect(slotLevelOfKey(null)).toBeNull();
  });
});

describe("F8: a spell used again is not a cast", () => {
  it("is a replay when it is a recast, a repeated save, a reflected spell or a repeat of an area", () => {
    for ( const flags of [{ recast: { n: 1 } }, { resave: true }, { reflected: true }, { areaTick: {} }] ) expect(isReplayUsage(flags)).toBe(true);
  });
  it("is not one for the cast itself, or the area's judged tick", () => {
    expect(isReplayUsage({})).toBe(false);
    expect(isReplayUsage(undefined)).toBe(false);
    expect(isReplayUsage({ areaTick: { judged: true } })).toBe(false);
  });
});

describe("F8: the Hit Dice asked, size by size", () => {
  it("lists the sizes the creature still has, largest first", () => {
    expect(dieSizes({ d6: 2, d10: 3, d8: 0 })).toEqual([{ die: "d10", available: 3 }, { die: "d6", available: 2 }]);
    expect(dieSizes({})).toEqual([]);
  });
  it("offers 1 up to what the creature has of the size, within what the slot still allows (Q6: fewer dice than the level is fine)", () => {
    expect(countsFor(7, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(countsFor(2, 5)).toEqual([1, 2]);
    expect(countsFor(3, 0)).toEqual([]);
    expect(countsFor(0, 4)).toEqual([]);
  });
  it("writes the healing as the dice spent plus the modifier written on the effect", () => {
    expect(healingFormula({ d10: 5 }, 5)).toBe("5d10 + 5");
    expect(healingFormula({ d6: 1, d10: 2 }, 3)).toBe("2d10 + 1d6 + 3");
    expect(healingFormula({ d8: 2 }, 0)).toBe("2d8");
    expect(healingFormula({ d8: 2 }, -1)).toBe("2d8 - 1");
  });
  it("keeps the best modifier when two casters put the effect on one creature", () => {
    expect(bestCarried([{ mod: 2 }, { mod: 5 }, { mod: 3 }]).mod).toBe(5);
    expect(bestCarried([])).toBeNull();
  });
});

describe("F8: afterCast carried by an effect (via)", () => {
  const rule = { via: "effect", effect: ID, hitDice: "slot" };
  it("is a valid rule, with no activity", () => {
    expect(validateAfterCast(rule)).toEqual([]);
    expect(validateAfterCast({ ...rule, minLevel: 3 })).toEqual([]);
  });
  it("needs its effect and its hitDice, and takes no activity or filter of the item kind", () => {
    for ( const bad of [{ via: "item", effect: ID, hitDice: "slot" }, { via: "effect", hitDice: "slot" }, { via: "effect", effect: "x", hitDice: "slot" },
      { via: "effect", effect: ID }, { ...rule, activity: ID }, { ...rule, regain: true }, { ...rule, school: "evo" }, { effect: ID }, { hitDice: "slot" }] ) {
      expect(validateAfterCast(bad).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
  it("fixes the touch the data does not measure, marked as a touch (Distant Spell widens it)", () => {
    expect(CONTENT["simbuls-synostodweomer"].ranges.EJ1suBcxXzFmYw3v).toEqual({ value: 5, units: "ft", touch: true });
    expect(validateEntry({ ranges: { [ID]: { value: 5, units: "ft", touch: true } } }, "x")).toEqual([]);
    expect(validateEntry({ ranges: { [ID]: { value: 5, units: "ft", touch: "yes" } } }, "x")).not.toEqual([]);
  });
  it("is declared on the spell and validates", () => {
    const entry = CONTENT["simbuls-synostodweomer"];
    expect(entry.afterCast).toEqual({ via: "effect", effect: "ZFeU6lKzEXaAhvu7", hitDice: "slot" });
    expect(validateEntry(entry, "simbuls-synostodweomer")).toEqual([]);
  });
});
