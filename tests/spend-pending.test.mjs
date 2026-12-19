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
  it("a card paid by a Bonus Action counts its own points at once", () => {
    expect(settleSpends({ own: { [FONT]: 2 }, waiting: {}, paid: "bonus" })).toEqual({ spent: { [FONT]: 2 }, wait: false, release: false });
  });
  it("a card with no cost of its own (a Metamagic option) waits, and counts nothing yet", () => {
    expect(settleSpends({ own: { [FONT]: 2 }, waiting: {}, paid: "free" })).toEqual({ spent: {}, wait: true, release: false });
  });
  it("the next card paid by an Action takes what waited and releases it", () => {
    expect(settleSpends({ own: {}, waiting: { [FONT]: 2 }, paid: "action" })).toEqual({ spent: { [FONT]: 2 }, wait: false, release: true });
  });
  it("waiting and own points add up", () => {
    expect(settleSpends({ own: { [FONT]: 1 }, waiting: { [FONT]: 2 }, paid: "bonus" }).spent).toEqual({ [FONT]: 3 });
  });
  it("opposite: points regained (a negative delta) are not a spend", () => {
    expect(settleSpends({ own: { [FONT]: -4 }, waiting: {}, paid: "bonus" })).toEqual({ spent: {}, wait: false, release: false });
    expect(settleSpends({ own: { [FONT]: -4 }, waiting: {}, paid: "free" }).wait).toBe(false);
  });
  it("opposite: a free card that spends nothing neither counts nor waits", () => {
    expect(settleSpends({ own: {}, waiting: {}, paid: "free" })).toEqual({ spent: {}, wait: false, release: false });
  });
  it("opposite: a Reaction that spends points (Bend Luck) neither counts nor waits", () => {
    expect(settleSpends({ own: { [FONT]: 2 }, waiting: {}, paid: "reaction" })).toEqual({ spent: {}, wait: false, release: false });
  });
  it("a Reaction does not release a waiting spend", () => {
    expect(settleSpends({ own: {}, waiting: { [FONT]: 2 }, paid: "reaction" })).toEqual({ spent: {}, wait: false, release: false });
  });
  it("a refunded card has no record, so nothing waits for the next card (the caller sums only the records still there)", () => {
    expect(settleSpends({ own: {}, waiting: {}, paid: "action" })).toEqual({ spent: {}, wait: false, release: false });
  });
  it("outside a combat the activation counts", () => {
    expect(settleSpends({ own: { [FONT]: 1 }, waiting: {}, paid: null, castTime: "action" }).spent).toEqual({ [FONT]: 1 });
  });
});

describe("F7: pendingHolds", () => {
  it("a card of the same turn holds, another turn does not", () => {
    expect(pendingHolds({ turn: TURN, at: 1 }, { turn: TURN, now: 5 })).toBe(true);
    expect(pendingHolds({ turn: "2.1", at: 1 }, { turn: TURN, now: 5 })).toBe(false);
  });
  it("outside a combat a card holds for a minute of world time, not in a combat turn", () => {
    const mark = { turn: null, at: 1000 };
    expect(pendingHolds(mark, { turn: null, now: 1000 + PENDING_SECONDS })).toBe(true);
    expect(pendingHolds(mark, { turn: null, now: 1000 + PENDING_SECONDS + 1 })).toBe(false);
    expect(pendingHolds(mark, { turn: TURN, now: 1001 })).toBe(false);
  });
  it("no mark, no hold", () => {
    expect(pendingHolds(null, { turn: TURN, now: 1 })).toBe(false);
  });
});
