/** §884: the marks of two legendary actions of the same creature, on the client that used them (runtime/turn/legendary-refund.mjs). */
import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";

const TURN = "flags.dnd5e-combat.legendaryTurn", SPENT = "system.resources.legact.spent";
class ForcedDeletion {}

/** A creature whose fields are kept by path. */
function creature(name) {
  const doc = { name, data: { [SPENT]: 0 } };
  doc.update = async changes => {
    for ( const [path, value] of Object.entries(changes) ) value instanceof ForcedDeletion ? delete doc.data[path] : (doc.data[path] = value);
  };
  return doc;
}

let takeLegendary, refundLegendary;
beforeAll(async () => {
  vi.stubGlobal("foundry", { utils: { getProperty: (doc, path) => doc.data[path], deepClone: v => structuredClone(v) },
    data: { operators: { ForcedDeletion } } });
  vi.doMock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {} }));
  ({ takeLegendary, refundLegendary } = await import("../module/scripts/runtime/turn/legendary-refund.mjs"));
});
afterAll(() => { vi.unstubAllGlobals(); vi.doUnmock("../module/scripts/runtime/shared.mjs"); });

describe("two legendary actions of one creature, the second forced while the first is aimed", () => {
  it("giving up the first leaves the second's mark and cost; giving up both leaves nothing", async () => {
    const lich = creature("Lich");
    await takeLegendary(lich, { id: "a" }, { [TURN]: "1:2", [SPENT]: 1 });
    await takeLegendary(lich, { id: "b" }, { [TURN]: "1:2", [SPENT]: 2 });
    await refundLegendary({ id: "a" });
    expect(lich.data).toEqual({ [TURN]: "1:2", [SPENT]: 1 });
    await refundLegendary({ id: "b" });
    expect(lich.data).toEqual({ [SPENT]: 0 });
  });
  it("opposite: another creature's later action keeps nothing of the one given up", async () => {
    const lich = creature("Lich"), dragon = creature("Dragon");
    await takeLegendary(lich, { id: "c" }, { [TURN]: "1:3", [SPENT]: 1 });
    await takeLegendary(dragon, { id: "d" }, { [TURN]: "1:3", [SPENT]: 1 });
    await refundLegendary({ id: "c" });
    expect(lich.data).toEqual({ [SPENT]: 0 });
    expect(dragon.data).toEqual({ [TURN]: "1:3", [SPENT]: 1 });
  });
});
