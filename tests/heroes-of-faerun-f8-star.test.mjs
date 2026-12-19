import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { saveReflectApplies, validateSaveResist } from "../module/scripts/core/rolls/save-resist.mjs";
import { coverWithFloor, strongerCover } from "../module/scripts/core/attack/cover.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const ID = "abcdefghijklmnop";
const isId = v => /^[a-zA-Z0-9]{16}$/.test(v);
// Lot F8 of Heroes of Faerun, spell 2: Holy Star of Mystra.

describe("F8: saveReflect carried by an active spell (whileEffect, maxLevel, noArea, by)", () => {
  const rule = { activity: ID, maxLevel: 7, singleTarget: true, noArea: true, whileEffect: ID, by: "caster" };
  const spell = { isSpell: true, school: "enc", targets: 1, level: 5, area: false };
  const ok = { charges: 0, reaction: true, effect: true };

  it("is offered with the effect and a Reaction, and no charge", () => {
    expect(saveReflectApplies(rule, spell, ok)).toBe(true);
  });
  it("is not offered without the effect, even with charges, or without a Reaction", () => {
    expect(saveReflectApplies(rule, spell, { ...ok, effect: false, charges: 3 })).toBe(false);
    expect(saveReflectApplies(rule, spell, { ...ok, reaction: false })).toBe(false);
  });
  it("is not offered for a spell cast above level 7, nor for one that made an area, nor for several targets", () => {
    expect(saveReflectApplies(rule, { ...spell, level: 8 }, ok)).toBe(false);
    expect(saveReflectApplies(rule, { ...spell, level: 7 }, ok)).toBe(true);
    expect(saveReflectApplies(rule, { ...spell, area: true }, ok)).toBe(false);
    expect(saveReflectApplies(rule, { ...spell, targets: 2 }, ok)).toBe(false);
  });
  it("keeps the charge rule without whileEffect (the Staff of Enchantment)", () => {
    const staff = { activity: ID, schools: ["enc"], singleTarget: true };
    expect(saveReflectApplies(staff, spell, { charges: 1, reaction: true })).toBe(true);
    expect(saveReflectApplies(staff, spell, { charges: 0, reaction: true })).toBe(false);
    expect(saveReflectApplies(staff, { ...spell, level: 9, area: true }, { charges: 1, reaction: true })).toBe(true);
  });
  it("validates the new options, and nothing else", () => {
    expect(validateSaveResist(rule, "x.", isId, "saveReflect")).toEqual([]);
    for ( const bad of [{ maxLevel: 0 }, { maxLevel: 10 }, { noArea: false }, { whileEffect: "short" }, { by: "bearer" }, { other: true }] ) {
      expect(validateSaveResist({ activity: ID, ...bad }, "x.", isId, "saveReflect").length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
});

describe("F8: a cover that is a floor", () => {
  it("is the stronger of the calculated cover and the floor", () => {
    expect(coverWithFloor(null, "threeQuarters").degree).toBe("threeQuarters");
    expect(coverWithFloor({ degree: "none" }, "threeQuarters").degree).toBe("threeQuarters");
    expect(coverWithFloor({ degree: "half" }, "threeQuarters").degree).toBe("threeQuarters");
    expect(coverWithFloor({ degree: "threeQuarters", bonus: 5 }, "threeQuarters", 5).inAc).toBe(5);
  });
  it("lets Total Cover win, and changes nothing without a floor", () => {
    const total = { degree: "total", bonus: null };
    expect(coverWithFloor(total, "threeQuarters")).toBe(total);
    const half = { degree: "half", bonus: 2 };
    expect(coverWithFloor(half, null)).toBe(half);
    expect(coverWithFloor(null, null)).toBeNull();
    expect(strongerCover("threeQuarters", "total")).toBe("total");
  });
  it("says the bonus the sheet already holds, so the AC is not counted twice", () => {
    expect(coverWithFloor(null, "threeQuarters", 5)).toMatchObject({ degree: "threeQuarters", bonus: 5, inAc: 5, manual: true });
  });
  it("is declared as a list of effect ids", () => {
    expect(validateEntry({ coverFloor: [ID] })).toEqual([]);
    expect(validateEntry({ coverFloor: [] }).length).toBeGreaterThan(0);
    expect(validateEntry({ coverFloor: ["short"] }).length).toBeGreaterThan(0);
  });
});

describe("F8: Holy Star of Mystra is declared", () => {
  const entry = CONTENT["holy-star-of-mystra"];
  it("keeps the mote on the caster, as a cover floor, with a light and a recast", () => {
    expect(validateEntry(entry)).toEqual([]);
    expect(entry.casterEffects.y2TqbGhkeDe8oiei).toEqual(["Mn7CmPM3Xk1Kfiae"]);
    expect(entry.dropsEffects).toEqual(["Mn7CmPM3Xk1Kfiae"]);
    expect(entry.coverFloor).toEqual(["Mn7CmPM3Xk1Kfiae"]);
    expect(entry.recast).toBe(true);
    expect(entry.light).toMatchObject({ on: "effect", bright: 5, dim: 10 });
  });
  it("deflects only a spell of level 7 or lower that targeted the bearer alone and made no area, while the mote is there", () => {
    expect(entry.saveReflect).toMatchObject({ maxLevel: 7, singleTarget: true, noArea: true, whileEffect: "Mn7CmPM3Xk1Kfiae", by: "caster" });
  });
  it("keeps the F0 data fixes (ranged attack, Force or Radiant)", () => {
    expect(entry.dataFixes.map(f => f.path)).toEqual(expect.arrayContaining(["system.activities.y2TqbGhkeDe8oiei.attack.type.value"]));
  });
});

describe("F8: replays that do not say who a spell affected (isReplayUsage)", () => {
  it("the card of a deflected spell and a plain zone tick are replays; the judged replay of a deflection is not", async () => {
    const { isReplayUsage } = await import("../module/scripts/core/effects/endings.mjs");
    expect(isReplayUsage({ reflected: true })).toBe(true);
    expect(isReplayUsage({ areaTick: { event: "burst" } })).toBe(true);
    expect(isReplayUsage({ areaTick: { event: "cunningStrike", judged: true } })).toBe(false);
    expect(isReplayUsage({ resave: {} })).toBe(true);
    expect(isReplayUsage({})).toBe(false);
  });
});

describe("F8: coverFloorOf on effects whose origin is inside a compendium", () => {
  it("does not throw on an embedded compendium uuid, and does not look at effects with no cover status", async () => {
    const { coverFloorOf } = await import("../module/scripts/adapter/attack/cover-floor.mjs");
    const seen = [];
    globalThis.fromUuidSync = (uuid, options) => {
      seen.push(uuid);
      if ( options?.strict !== false ) throw new Error("embedded compendium uuid");
      return null;
    };
    const effect = (statuses, origin) => ({ statuses: new Set(statuses), origin, _stats: {} });
    const actor = { appliedEffects: [effect(["prone"], "Compendium.mod.pack.Actor.AAAAAAAAAAAAAAAA.Item.BBBBBBBBBBBBBBBB"),
      effect(["coverHalf"], "Compendium.mod.pack.Actor.AAAAAAAAAAAAAAAA.Item.BBBBBBBBBBBBBBBB")] };
    expect(coverFloorOf(actor)).toBe(null);
    expect(seen).toHaveLength(1);
    delete globalThis.fromUuidSync;
  });
});
