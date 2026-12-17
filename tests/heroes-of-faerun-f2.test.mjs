import { describe, it, expect } from "vitest";
import { open, advance, applicationPlan } from "../module/scripts/core/engine/action.mjs";
import { RESOLUTION_BASE } from "./helpers.mjs";

// Lot F2 (Heroes of Faerun spells): the pure rules of the new or corrected bricks, with synthetic data.

describe("F2: magic evasion keeps a failed save at the full damage", () => {
  const T = (n, extra={}) => ({ token: `T${n}`, actor: `A${n}`, name: `Target ${n}`, ac: 12, ...extra });
  const multipliers = (save, targets, totals) => {
    let { resolution } = open({ ...RESOLUTION_BASE, plan: { save, damage: "author", effects: [] }, targets });
    totals.forEach((total, i) => ({ resolution } = advance(resolution, { type: "saveRolled", actor: `A${i + 1}`, total, messageId: `s${i}` })));
    return applicationPlan(resolution).map(e => e.multiplier);
  };
  const save = { ability: "con", dc: 15, onSave: "half", activity: "Act", chained: false };

  it("a success takes nothing, a failure takes everything, whatever the ability", () => {
    expect(multipliers(save, [T(1, { magicEvasion: true }), T(2, { magicEvasion: true })], [20, 3])).toEqual([0, 1]);
  });
  it("without the rule a success still halves", () => {
    expect(multipliers(save, [T(1)], [20])).toEqual([0.5]);
  });
  it("true Evasion is unchanged: nothing on a success, half on a failure", () => {
    expect(multipliers({ ...save, ability: "dex" }, [T(1, { evasion: true }), T(2, { evasion: true })], [20, 3])).toEqual([0, 0.5]);
  });
  it("a save that gives nothing on a success is left alone", () => {
    expect(multipliers({ ...save, onSave: "none" }, [T(1, { magicEvasion: true })], [20])).toEqual([0]);
  });
});
