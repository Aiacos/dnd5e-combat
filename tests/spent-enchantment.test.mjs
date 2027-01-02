import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { spendStep, GIVEN_UP_UNTIL_MS } from "../module/scripts/core/items/spent-enchantment.mjs";

/** #532 — an enchantment that lasts one casting is spent by a use applied, never by a use given up. Played: `spent-enchantment-given-up`. */
const routes = {};
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => { (routes[hook] ??= []).push(fn); } }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (_key, fn) => fn() }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {} }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: item => ({ entry: item?.rule ?? null }) }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ originItemOf: effect => effect.source }));

describe("when a use with no resolution spends the enchantment", () => {
  it("given up — its card is gone — it spends nothing, whatever its age", () => {
    expect(spendStep({ card: false, type: "attack" })).toBe("leave");
    expect(spendStep({ card: false, type: "save", age: GIVEN_UP_UNTIL_MS })).toBe("leave");
  });
  it("resolved by the engine, the resolution spends it", () => expect(spendStep({ card: true, resolution: true, type: "save" })).toBe("leave"));
  it("may still be given up: waits, until a die is rolled or it is too late to give it up", () => {
    for ( const type of ["attack", "damage", "heal", "summon", "teleport"] ) {
      expect(spendStep({ card: true, type, age: 20000 })).toBe("wait");
      expect(spendStep({ card: true, type, rolled: true, age: 20000 })).toBe("spend");
      expect(spendStep({ card: true, type, age: GIVEN_UP_UNTIL_MS })).toBe("spend");
    }
  });
  it("opposite: a use that asks nothing after its card spends it (an area with nobody in it)", () => {
    expect(spendStep({ card: true, type: "save", age: 15000 })).toBe("spend");
  });
});

describe("the enchantment on the spell, on the active GM's client", () => {
  let messages, item, n = 0;
  beforeAll(async () => { (await import("../module/scripts/runtime/items/spent-enchantments.mjs")).registerSpentEnchantments(); });
  beforeEach(() => {
    vi.useFakeTimers();
    messages = new Map();
    globalThis.game = { messages: { get: id => messages.get(id), some: fn => [...messages.values()].some(fn) } };
    const effects = new Map([["one", { id: "one", name: "One Cast", isAppliedEnchantment: true, source: { rule: { enchantmentSpent: true } } }]]);
    effects.filter = fn => [...effects.values()].filter(fn);
    item = { id: "bolt", uuid: "Item.bolt", name: "Fire Bolt", effects, deleteEmbeddedDocuments: async (_type, ids) => ids.forEach(id => effects.delete(id)) };
    item.actor = { items: new Map([["bolt", item]]) };
  });
  afterEach(() => { vi.useRealTimers(); });

  const post = type => {
    const card = { id: `card${++n}`, type: "usage", getFlag: () => null, getAssociatedActivity: () => ({ type, item }) };
    messages.set(card.id, card);
    for ( const fn of routes.createChatMessage ) fn(card);
    return card.id;
  };

  it("the roll window closed, the card erased: the enchantment stays", async () => {
    messages.delete(post("attack"));
    await vi.advanceTimersByTimeAsync(GIVEN_UP_UNTIL_MS * 2);
    expect(item.effects.size).toBe(1);
  });
  it("the roll window left open 40 seconds, then given up: it stays", async () => {
    const id = post("attack");
    await vi.advanceTimersByTimeAsync(40000);
    expect(item.effects.size).toBe(1);
    messages.delete(id);
    await vi.advanceTimersByTimeAsync(GIVEN_UP_UNTIL_MS * 2);
    expect(item.effects.size).toBe(1);
  });
  it("opposite: the attack rolled after 40 seconds, it is spent", async () => {
    const id = post("attack");
    await vi.advanceTimersByTimeAsync(40000);
    messages.set("roll", { rolls: [{}], _source: { system: { origin: id } } });
    await vi.advanceTimersByTimeAsync(20000);
    expect(item.effects.size).toBe(0);
  });
  it("opposite: an area with nobody in it, it is spent as before", async () => {
    post("save");
    await vi.advanceTimersByTimeAsync(16000);
    expect(item.effects.size).toBe(0);
  });
});
