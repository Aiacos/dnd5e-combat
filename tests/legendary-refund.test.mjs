import { describe, it, expect } from "vitest";
import { legendaryUndo, SPENT_PATH } from "../module/scripts/core/turn/legendary-refund.mjs";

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
  it("opposite: a use whose action dnd5e spent itself touches no counter", () => {
    expect(legendaryUndo({ [TURN]: "1:2" }, {}, () => 1)).toEqual({ set: {}, remove: [TURN] });
  });
});
