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

describe("F2: the cast level of a later activity, read on the effect the spell placed", () => {
  it("no concentration: the effect's scaling gives the level, the concentration's wins when there is one", async () => {
    const { followUpScaling } = await import("../module/scripts/core/engine/usage.mjs");
    expect(followUpScaling({ spellLevel: 3, consumesSlot: false, scaling: 0, effectScaling: 2 })).toEqual({ scaling: 2, slot: "spell5" });
    expect(followUpScaling({ spellLevel: 3, consumesSlot: false, concentrationScaling: 1, effectScaling: 2 })).toEqual({ scaling: 1, slot: "spell4" });
    expect(followUpScaling({ spellLevel: 3, consumesSlot: false, effectScaling: 0 })).toBeNull();
    expect(followUpScaling({ spellLevel: 3, consumesSlot: true, effectScaling: 2 })).toBeNull();
  });
});

describe("F2: an area that carries effects", () => {
  it("`zoneCarries` is a list of effect ids", async () => {
    const { validateEntry } = await import("../module/scripts/core/content/content.mjs");
    expect(validateEntry({ zoneCarries: ["jbTn1EbfuRxsuR92"] })).toEqual([]);
    expect(validateEntry({ zoneCarries: [] }).length).toBeGreaterThan(0);
    expect(validateEntry({ zoneCarries: ["short"] }).length).toBeGreaterThan(0);
    expect(validateEntry({ zoneCarries: "jbTn1EbfuRxsuR92" }).length).toBeGreaterThan(0);
  });
});
