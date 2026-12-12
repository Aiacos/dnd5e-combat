/**
 * #362: two fixes of the same item at once (the creation hook, not awaited, and a world diagnostic task re-reading the same item)
 * create a given effect id once; a duplicate refused by the server once the effect is there is not a failure.
 */
import { describe, it, expect, beforeAll } from "vitest";

let applyDataFixes;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { get: () => null } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.fromUuidSync ??= () => null;
  globalThis.CONFIG ??= { DND5E: {}, specialStatusEffects: {}, queries: {} };
  ({ applyDataFixes } = await import("../module/scripts/adapter/content/data-fixes.mjs"));
});

const tick = () => new Promise(resolve => setTimeout(resolve, 5));

/** An item whose writes take a moment, like a round trip to the server, and whose server refuses a duplicate effect id. */
function fakeItem({ held=[], otherClient=false }={}) {
  const ids = new Set(held);
  const calls = { update: 0, create: [] };
  return {
    calls, uuid: "Actor.a.Item.rope",
    effects: { has: id => ids.has(id) },
    async update() { calls.update++; await tick(); },
    async updateEmbeddedDocuments() { await tick(); },
    async createEmbeddedDocuments(_name, data) {
      calls.create.push(data.map(e => e._id));
      await tick();
      // otherClient: another GM's client created it while our request was on its way.
      if ( otherClient ) for ( const e of data ) ids.add(e._id);
      for ( const e of data ) {
        if ( ids.has(e._id) && !otherClient ) throw new Error(`The _id [${e._id}] already exists within the parent collection: Item [rope] effects`);
      }
      if ( otherClient ) throw new Error(`The _id [${data[0]._id}] already exists within the parent collection: Item [rope] effects`);
      for ( const e of data ) ids.add(e._id);
    }
  };
}

const plan = () => ({ item: { "system.activities.Y0LvyxjfVHNbp4CG.effects": [{ _id: "dasRopeBound0000" }] }, effects: [],
  create: [{ _id: "dasRopeBound0000", name: "Bound" }], fields: [] });

describe("applyDataFixes (#362)", () => {
  it("two fixes of the same item at once create the effect once, and neither fails", async () => {
    const item = fakeItem();
    const results = await Promise.allSettled([applyDataFixes(item, plan()), applyDataFixes(item, plan())]);
    expect(results.map(r => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(item.calls.create).toEqual([["dasRopeBound0000"]]);
  });

  it("an effect the item already holds is not created again", async () => {
    const item = fakeItem({ held: ["dasRopeBound0000"] });
    await applyDataFixes(item, plan());
    expect(item.calls.create).toEqual([]);
    expect(item.calls.update).toBe(1);
  });

  it("a duplicate refused because another client created it is not a failure", async () => {
    const item = fakeItem({ otherClient: true });
    await expect(applyDataFixes(item, plan())).resolves.toBeUndefined();
  });

  it("any other refusal still fails", async () => {
    const item = fakeItem();
    item.createEmbeddedDocuments = async () => { throw new Error("validation failed"); };
    await expect(applyDataFixes(item, plan())).rejects.toThrow("validation failed");
    // The next fix of the same item still runs.
    const again = fakeItem();
    again.uuid = item.uuid;
    await applyDataFixes(again, plan());
    expect(again.calls.create).toEqual([["dasRopeBound0000"]]);
  });
});
