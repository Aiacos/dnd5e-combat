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

describe("F2: effects that belong to the caster", () => {
  it("`casterEffects` maps an activity id to a list of effect ids", async () => {
    const { validateEntry } = await import("../module/scripts/core/content/content.mjs");
    expect(validateEntry({ casterEffects: { Kp4FocISru3OyCeK: ["mFaLCt7nvzFRKyJG"] } })).toEqual([]);
    expect(validateEntry({ casterEffects: {} }).length).toBeGreaterThan(0);
    expect(validateEntry({ casterEffects: { Kp4FocISru3OyCeK: [] } }).length).toBeGreaterThan(0);
    expect(validateEntry({ casterEffects: { short: ["mFaLCt7nvzFRKyJG"] } }).length).toBeGreaterThan(0);
    expect(validateEntry({ casterEffects: ["mFaLCt7nvzFRKyJG"] }).length).toBeGreaterThan(0);
  });
});

describe("F2: the eight spell declarations", async () => {
  const { CONTENT } = await import("../module/scripts/content/index.mjs");
  const F2 = ["cacophonic-shield", "dirge", "doomtide", "elusion", "spellfire-flare", "spellfire-storm", "sylunes-viper", "wardaway"];

  it("every entry reaches the shipped content", () => {
    for ( const id of F2 ) expect(CONTENT[id], id).toBeTruthy();
  });
  it("the two Emanations: nothing when they appear, a replay on entering and at the end of a turn, allies spared outside the cast window", () => {
    for ( const id of ["cacophonic-shield", "dirge"] ) {
      expect(CONTENT[id].quietPose, id).toBe(true);
      expect(CONTENT[id].zoneAffects, id).toBe("enemy");
      expect(CONTENT[id].triggers[0]).toMatchObject({ on: ["enter", "turnEnd"] });
    }
    expect(CONTENT["cacophonic-shield"].triggers[0].do[0]).toEqual({ type: "replay", activity: "lLOy0jFLtFX4TtFv" });
    expect(CONTENT["cacophonic-shield"]).toMatchObject({ dropsEffects: ["mFaLCt7nvzFRKyJG"], casterEffects: { Kp4FocISru3OyCeK: ["mFaLCt7nvzFRKyJG"] } });
    expect(CONTENT["cacophonic-shield"].triggers[1]).toMatchObject({ on: "preAttackRoll", defends: true });
  });
  it("Dirge: the healing ban rides on the area, the Speed only on a success", () => {
    expect(CONTENT["dirge"]).toMatchObject({ zoneCarries: ["jbTn1EbfuRxsuR92"], blocksHealing: ["jbTn1EbfuRxsuR92"],
      dropsEffects: ["jbTn1EbfuRxsuR92"], savedEffects: ["VS69LzoYn6mQrNVz"] });
  });
  it("Doomtide: Darkness on the area and a drift of 10 feet at the caster's turn", () => {
    expect(CONTENT["doomtide"].light).toEqual({ on: "area", darkness: true });
    expect(CONTENT["doomtide"].casterPulse.away).toEqual({ distance: 10, units: "ft" });
  });
  it("Elusion: Advantage against magic and magic evasion", () => {
    expect(CONTENT["elusion"]).toEqual({ saveAdvantage: ["magic"], magicEvasion: true });
  });
  it("Spellfire Flare: cover ignored, one blast per slot level", () => {
    expect(CONTENT["spellfire-flare"]).toEqual({ attackIgnoresCover: true, projectiles: { count: "@item.level", attack: true } });
  });
  it("Spellfire Storm: the spell loss rides on the area, its effect is created by a data fix", () => {
    const entry = CONTENT["spellfire-storm"];
    expect(entry.zoneCarries).toEqual(["sfStormSpellLoss"]);
    expect(entry.spellFailure).toEqual({ save: "con" });
    expect(entry.dataFixes[0]).toMatchObject({ effect: "sfStormSpellLoss" });
    expect(entry.dataFixes[0].effect).toHaveLength(16);
  });
  it("Syluné's Viper: the Bite only under the spell, the spell ends with its Temporary Hit Points (its own effect only)", () => {
    const entry = CONTENT["sylunes-viper"];
    expect(entry.usageLimits).toEqual({ f1nWOZVSG7Tv13yz: { whileEffect: "06YjZvu9VuRCT46b" } });
    expect(entry.endsWhen).toEqual({ tempHpGone: ["06YjZvu9VuRCT46b"] });
  });
  it("Wardaway: Constructs and Undead succeed, one action or Bonus Action", () => {
    expect(CONTENT["wardaway"]).toEqual({ saveAutoSuccess: { types: ["construct", "undead"] }, actionOrBonus: true });
  });
});
