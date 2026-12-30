/**
 * ROL-190: a check the engine rolls and judges itself waits for what is offered after the die, and reads the total that is kept.
 * adapter/rolls/settled-check.mjs alone, then its readers: `rolledAndShown` (runtime/shared.mjs) and `castingCheck`
 * (adapter/spells/dispel.mjs).
 */
import { describe, it, expect, vi } from "vitest";

globalThis.CONFIG = { DND5E: {} };
globalThis.game = { messages: { keys: () => [], contents: [] } };
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ originItemOf: () => null }));
vi.mock("../module/scripts/adapter/areas/areas.mjs", () => ({ zoneCenter: () => null }));
vi.mock("../module/scripts/adapter/items/scrolls.mjs", () => ({ isSpellCast: () => false, spellLevelOf: () => 0 }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ identifierOf: () => ({ id: null }) }));

const { holdCheck, settledTotal, checkCards } = await import("../module/scripts/adapter/rolls/settled-check.mjs");
const { rolledAndShown } = await import("../module/scripts/runtime/shared.mjs");
const { castingCheck } = await import("../module/scripts/adapter/spells/dispel.mjs");

const tick = () => new Promise(resolve => setTimeout(resolve, 10));

describe("ROL-190 — the total that counts", () => {
  it("nothing offered on that roll: its own total, at once; no roll: null", async () => {
    expect(await settledTotal([{ total: 12 }])).toBe(12);
    expect(await settledTotal(null)).toBe(null);
    expect(await settledTotal([])).toBe(null);
  });

  it("offers in progress: waits for them, then the total they leave", async () => {
    const roll = { total: 5 };
    let answer;
    holdCheck(roll, new Promise(resolve => { answer = resolve; }));
    let total;
    const reading = settledTotal([roll]).then(t => { total = t; });
    await tick();
    expect(total).toBe(undefined);
    answer(17);
    await reading;
    expect(total).toBe(17);
  });

  it("the offers failed, or say nothing: the roll's own total", async () => {
    const failed = { total: 5 };
    holdCheck(failed, Promise.reject(new Error("no answer")));
    expect(await settledTotal([failed])).toBe(5);
    const silent = { total: 6 };
    holdCheck(silent, Promise.resolve(undefined));
    expect(await settledTotal([silent])).toBe(6);
  });
});

describe("ROL-190 — a check asked of a client that left: the die on its card", () => {
  const card = (id, actor, target, total) => ({ id, speaker: { actor }, rolls: [{ total, options: { target } }] });
  const hero = { id: "hero" };

  it("the card of this check, posted since the question; without one, null: the check is still to roll", () => {
    const before = card("m1", "hero", 15, 3);
    game.messages = { keys: () => ["m1"], contents: [before] };
    const cards = checkCards(hero, 15);
    expect(cards.total()).toBe(null);
    game.messages = { keys: () => ["m1", "m2"], contents: [before, card("m2", "hero", 15, 18)] };
    expect(cards.total()).toBe(18);
  });

  it("opposite: another creature's card, another DC, a card without a roll do not count", () => {
    game.messages = { keys: () => [], contents: [] };
    const cards = checkCards(hero, 15);
    game.messages = { keys: () => ["a", "b", "c"], contents: [card("a", "other", 15, 18), card("b", "hero", 20, 18), { id: "c", speaker: { actor: "hero" }, rolls: [] }] };
    expect(cards.total()).toBe(null);
  });
});

describe("ROL-190 — the readers", () => {
  it("rolledAndShown gives the rolls with the first one's total as kept, lower as well as higher; the original is not rewritten", async () => {
    for ( const kept of [19, 2] ) {
      const roll = { total: 9, formula: "1d20" };
      holdCheck(roll, Promise.resolve(kept));
      const rolls = await rolledAndShown(async () => [roll]);
      expect(rolls[0].total).toBe(kept);
      expect(rolls[0].formula).toBe("1d20");
      expect(roll.total).toBe(9);
    }
  });

  it("rolledAndShown hands anything else back as it is: an unchanged roll, no roll, a result that is no list", async () => {
    const rolls = [{ total: 9 }];
    expect(await rolledAndShown(async () => rolls)).toBe(rolls);
    expect(await rolledAndShown(async () => null)).toBe(null);
    const search = { roll: {}, total: 4 };
    expect(await rolledAndShown(async () => search)).toBe(search);
  });

  it("castingCheck adds its bonus to the total that is kept", async () => {
    const roll = { total: 7 };
    const actor = { rollAbilityCheck: async () => { holdCheck(roll, Promise.resolve(15)); return [roll]; } };
    expect(await castingCheck(actor, "int", 14, { bonus: 3 })).toBe(18);
    expect(await castingCheck({ rollAbilityCheck: async () => null }, "int", 14, { bonus: 3 })).toBe(null);
  });
});
