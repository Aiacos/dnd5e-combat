/**
 * #540: a readied action is asked once, when the enemy comes within range. The pieces the core chains after a checkpoint lose the
 * module's options: `moveKeepingFlags` finds them again by the id of the first piece; `splitForReady` groups what is due on one square.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { continuedFlags, moveKeepingFlags } from "../module/scripts/adapter/movement/movement.mjs";
import { movedByReaction, splitForReady, standsAt } from "../module/scripts/runtime/engine/reactions.mjs";

let saved;
beforeEach(() => {
  saved = globalThis.foundry;
  let n = 0;
  globalThis.foundry = { ...saved, utils: { ...saved?.utils, randomID: () => `move${++n}` } };
});
afterEach(() => { globalThis.foundry = saved; });

describe("moveKeepingFlags", () => {
  const flags = { cleared: true };
  it("the chained pieces of this move keep the options, another move's do not, and nothing is left afterwards", async () => {
    const seen = {};
    const token = { move: async (waypoints, options) => {
      Object.assign(seen, { id: options.id, own: options["dnd5e-combat"], first: continuedFlags(token, { chain: [] }),
        later: continuedFlags(token, { chain: [options.id, "x"] }), other: continuedFlags(token, { chain: ["elsewhere"] }) });
      return true;
    } };
    expect(await moveKeepingFlags(token, [{ x: 1 }], { "dnd5e-combat": flags })).toBe(true);
    expect(seen).toEqual({ id: "move1", own: flags, first: null, later: flags, other: null });
    expect(continuedFlags(token, { chain: ["move1"] })).toBeNull();
  });
  it("forgotten too when the move fails", async () => {
    const token = { move: async () => { throw new Error("refused"); } };
    await expect(moveKeepingFlags(token, [], { "dnd5e-combat": flags })).rejects.toThrow("refused");
    expect(continuedFlags(token, { chain: ["move1"] })).toBeNull();
  });
});

describe("splitForReady", () => {
  const token = { _source: { x: 0, y: 0 }, getCompleteMovementPath: path => path };
  const path = [1, 2, 3].map(x => ({ x: x * 100, y: 0 }));
  const split = threats => splitForReady(token, path, threats);
  it("two creatures due on the same square are asked together", () => {
    const a = { token: "a", ready: true, at: 2 }, b = { token: "b", approach: true, at: 2 }, later = { token: "c", ready: true, at: 3 };
    const cut = split(["leaves", a, b, later]);
    expect(cut.before).toEqual(["leaves"]);
    expect(cut.ready).toEqual([a, b]);
    expect([cut.first.map(p => p.x), cut.rest.map(p => p.x)]).toEqual([[100, 200], [300]]);
  });
  it("nothing readied on the way: no cut", () => expect(split(["leaves"])).toBeNull());
  it("moved away by a reaction on approach, whichever of the group it is", () => {
    const cut = split([{ token: "a", ready: true, at: 2 }, { token: "b", approach: true, at: 2 }]);
    expect(movedByReaction({ _source: { x: 200.2, y: 0 } }, cut, { x: 0, y: 0 })).toBe(false);
    expect(movedByReaction({ _source: { x: 500, y: 0 } }, cut, { x: 0, y: 0 })).toBe(true);
  });
  it("standsAt: to the pixel", () => expect([standsAt({ _source: { x: 99.6, y: 0 } }, { x: 100, y: 0 }), standsAt({ _source: { x: 99, y: 0 } }, { x: 100, y: 0 })]).toEqual([true, false]));
});
