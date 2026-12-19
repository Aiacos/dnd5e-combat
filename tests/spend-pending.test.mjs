import { describe, it, expect } from "vitest";
import { settleSpends, pendingHolds, PENDING_SECONDS } from "../module/scripts/core/items/spend-pending.mjs";
import { validateAfterItem, afterItemMatches, asksCreature, includesSelf, AFTER_ITEM_TARGETS } from "../module/scripts/core/items/after-item.mjs";

// Heroes of Faerun lot F7, brick 1: sorcery points spent (`afterItem.spends`).

const TURN = "3.1";
const FONT = "font-of-magic";

describe("F7: spends in an afterItem rule", () => {
  const rule = { spends: { item: FONT, min: 1 }, castTime: ["action", "bonus"], offers: { oMBPgiikMtgHnqD0: "selfOrCreature" } };
  it("validates: spends instead of items, selfOrCreature as a target", () => {
    expect(validateAfterItem(rule)).toEqual([]);
    expect(AFTER_ITEM_TARGETS).toContain("selfOrCreature");
  });
  it("refuses both items and spends, a missing or null min, an unknown key, `used`", () => {
    expect(validateAfterItem({ ...rule, items: ["x"] }).length).toBeGreaterThan(0);
    expect(validateAfterItem({ ...rule, spends: { item: FONT } }).length).toBeGreaterThan(0);
    expect(validateAfterItem({ ...rule, spends: { item: FONT, min: 0 } }).length).toBeGreaterThan(0);
    expect(validateAfterItem({ ...rule, spends: { item: FONT, min: 1, more: 1 } }).length).toBeGreaterThan(0);
    expect(validateAfterItem({ ...rule, used: ["oMBPgiikMtgHnqD0"] }).length).toBeGreaterThan(0);
  });
  it("a rule with neither items nor spends is still refused", () => {
    expect(validateAfterItem({ offers: { oMBPgiikMtgHnqD0: "self" } }).length).toBeGreaterThan(0);
  });
  it("matches a use that spent enough, whatever the item used", () => {
    expect(afterItemMatches(rule, { id: "create-spell-slot", castTime: "bonus", spent: { [FONT]: 2 } })).toBe(true);
    expect(afterItemMatches(rule, { id: "fireball", castTime: "action", paid: "action", spent: { [FONT]: 1 } })).toBe(true);
  });
  it("opposites: nothing spent, another item spent, the cost not an action or a Bonus Action", () => {
    expect(afterItemMatches(rule, { id: "fireball", castTime: "action", paid: "action", spent: {} })).toBe(false);
    expect(afterItemMatches(rule, { id: "fireball", castTime: "action", paid: "action" })).toBe(false);
    expect(afterItemMatches(rule, { id: "fireball", castTime: "action", paid: "action", spent: { "superiority-dice": 3 } })).toBe(false);
    expect(afterItemMatches(rule, { id: "bend-luck", castTime: "reaction", paid: "reaction", spent: { [FONT]: 1 } })).toBe(false);
  });
  it("min counts: 2 points asked, 1 spent: no", () => {
    expect(afterItemMatches({ ...rule, spends: { item: FONT, min: 2 } }, { id: "x", castTime: "bonus", spent: { [FONT]: 1 } })).toBe(false);
  });
  it("selfOrCreature asks for a creature and lets the bearer be the one", () => {
    expect(asksCreature("selfOrCreature")).toBe(true);
    expect(includesSelf("selfOrCreature")).toBe(true);
    expect(includesSelf("creature")).toBe(false);
    expect(includesSelf("self")).toBe(true);
  });
});

describe("F7: settleSpends", () => {
  const at = { turn: TURN, now: 100 };
  it("a card paid by a Bonus Action counts its own points at once", () => {
    expect(settleSpends({ own: { [FONT]: 2 }, mark: null, paid: "bonus" }, at)).toEqual({ spent: { [FONT]: 2 }, mark: null });
  });
  it("a card with no cost of its own (a Metamagic option) waits", () => {
    const r = settleSpends({ own: { [FONT]: 2 }, mark: null, paid: "free" }, at);
    expect(r.spent).toEqual({});
    expect(r.mark).toEqual({ turn: TURN, at: 100, spent: { [FONT]: 2 } });
  });
  it("the next card of the same turn paid by an Action takes what waited", () => {
    const mark = { turn: TURN, at: 100, spent: { [FONT]: 2 } };
    expect(settleSpends({ own: {}, mark, paid: "action" }, at)).toEqual({ spent: { [FONT]: 2 }, mark: null });
  });
  it("waiting spends add up; a free card with nothing spent keeps the mark", () => {
    const mark = { turn: TURN, at: 100, spent: { [FONT]: 1 } };
    expect(settleSpends({ own: { [FONT]: 1 }, mark, paid: "free" }, at).mark.spent).toEqual({ [FONT]: 2 });
    expect(settleSpends({ own: {}, mark, paid: "free" }, at).mark).toBe(mark);
  });
  it("opposite: a mark of another turn is dropped, never counted", () => {
    const mark = { turn: "2.1", at: 50, spent: { [FONT]: 2 } };
    expect(settleSpends({ own: {}, mark, paid: "action" }, at)).toEqual({ spent: {}, mark: null });
  });
  it("opposite: points regained (a negative delta) are not a spend", () => {
    expect(settleSpends({ own: { [FONT]: -4 }, mark: null, paid: "bonus" }, at)).toEqual({ spent: {}, mark: null });
  });
  it("opposite: a Reaction that spends points (Bend Luck) neither counts nor waits", () => {
    expect(settleSpends({ own: { [FONT]: 2 }, mark: null, paid: "reaction" }, at)).toEqual({ spent: {}, mark: null });
  });
  it("a Reaction does not release a waiting spend", () => {
    const mark = { turn: TURN, at: 100, spent: { [FONT]: 2 } };
    const r = settleSpends({ own: {}, mark, paid: "reaction" }, at);
    expect(r.spent).toEqual({});
    expect(r.mark).toBe(mark);
  });
  it("outside a combat the activation counts, and a waiting spend lasts a minute", () => {
    const out = { turn: null, now: 1000 };
    expect(settleSpends({ own: { [FONT]: 1 }, mark: null, paid: null, castTime: "action" }, out).spent).toEqual({ [FONT]: 1 });
    const mark = { turn: null, at: 1000, spent: { [FONT]: 1 } };
    expect(pendingHolds(mark, { turn: null, now: 1000 + PENDING_SECONDS })).toBe(true);
    expect(pendingHolds(mark, { turn: null, now: 1000 + PENDING_SECONDS + 1 })).toBe(false);
    expect(pendingHolds(mark, { turn: TURN, now: 1001 })).toBe(false);
  });
});
