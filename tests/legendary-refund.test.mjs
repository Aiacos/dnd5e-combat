import { describe, it, expect } from "vitest";
import { handOver, legendaryUndo, SPENT_PATH } from "../module/scripts/core/turn/legendary-refund.mjs";

const TURN = "flags.dnd5e-combat.legendaryTurn", LOCK = "flags.dnd5e-combat.legendaryLocked.abc";

describe("a legendary action given up (§884)", () => {
  it("removes the marks that were not there, puts back those that were", () => {
    expect(legendaryUndo({ [TURN]: "1:2", [LOCK]: true }, { [TURN]: "1:0" }, () => null)).toEqual({ set: { [TURN]: "1:0" }, remove: [LOCK] });
  });
  it("gives back the actions it spent, and only those", () => {
    const now = () => 3;   // another one spent since
    expect(legendaryUndo({ [SPENT_PATH]: 2 }, { [SPENT_PATH]: 0 }, now).set).toEqual({ [SPENT_PATH]: 1 });
    expect(legendaryUndo({ [SPENT_PATH]: 1 }, {}, () => 0).set).toEqual({ [SPENT_PATH]: 0 });
  });
  describe("a second action forced while the first is still being aimed", () => {
    const first = () => ({ update: { [TURN]: "1:2", [LOCK]: true, [SPENT_PATH]: 1 }, former: { [TURN]: "1:0" } });
    const second = () => ({ update: { [TURN]: "1:2", [SPENT_PATH]: 2 }, former: { [TURN]: "1:2", [SPENT_PATH]: 1 } });
    it("the first given up: the second keeps « already one this turn », the first's own lock and cost go", () => {
      const a = first(), b = second();
      expect(legendaryUndo(handOver(a, [b]), a.former, () => 2)).toEqual({ set: { [SPENT_PATH]: 1 }, remove: [LOCK] });
    });
    it("then the second given up too: back to what was there before both", () => {
      const a = first(), b = second();
      handOver(a, [b]);
      expect(legendaryUndo(handOver(b, []), b.former, () => 1)).toEqual({ set: { [TURN]: "1:0", [SPENT_PATH]: 0 }, remove: [] });
    });
    it("opposite: the second given up alone puts back the first's mark", () => {
      const b = second();
      expect(legendaryUndo(handOver(b, []), b.former, () => 2).set).toEqual({ [TURN]: "1:2", [SPENT_PATH]: 1 });
    });
  });
  it("opposite: a use whose action dnd5e spent itself touches no counter", () => {
    expect(legendaryUndo({ [TURN]: "1:2" }, {}, () => 1)).toEqual({ set: {}, remove: [TURN] });
  });
});
