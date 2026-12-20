import { describe, it, expect } from "vitest";
import { maximizeDice, boostedTempHp, validateBountiful } from "../module/scripts/core/health/bountiful-health.mjs";
import { fortitudeSave, validateFortitude } from "../module/scripts/core/monsters/fortitude.mjs";
import { isBloodiedHp } from "../module/scripts/core/characters/feats.mjs";
import { turnStartHealDue } from "../module/scripts/core/effects/self-care.mjs";

describe("Heroes of Faerun F8 C", () => {
  it("rolls a Hit Die at its maximum", () => {
    expect(maximizeDice("max(1, 1d8 + @abilities.con.mod)")).toBe("max(1, 8 + @abilities.con.mod)");
    expect(maximizeDice("2d10 + 1d6 + 3")).toBe("20 + 6 + 3");
  });

  it("raises a gain of Temporary Hit Points, never a zero", () => {
    expect(boostedTempHp(6, 5)).toBe(11);
    expect(boostedTempHp(0, 5)).toBe(0);
    expect(boostedTempHp(6, 0)).toBe(6);
  });

  it("validates the two boon keys", () => {
    expect(validateBountiful({ tempHpBonus: 5, hitDiceMaximum: true })).toEqual([]);
    expect(validateBountiful({ tempHpBonus: 0 })).toHaveLength(1);
    expect(validateBountiful({ hitDiceMaximum: false })).toHaveLength(1);
  });

  it("Mechanical Determination: lightning skips the save, radiant no longer does", () => {
    const hit = { hp: 3, through: 4, taken: 4 };
    expect(fortitudeSave({ ...hit, types: ["slashing"], breakers: ["lightning"] })).toEqual({ ability: "con", dc: 9 });
    expect(fortitudeSave({ ...hit, types: ["lightning"], breakers: ["lightning"] })).toBeNull();
    expect(fortitudeSave({ ...hit, types: ["radiant"], breakers: ["lightning"] })).toEqual({ ability: "con", dc: 9 });
    expect(fortitudeSave({ ...hit, types: ["radiant"] })).toBeNull();
    expect(validateFortitude(true)).toEqual([]);
    expect(validateFortitude({ breakers: ["lightning"] })).toEqual([]);
    expect(validateFortitude({ breakers: [] })).toHaveLength(1);
    expect(validateFortitude({ other: 1 })).toHaveLength(1);
  });

  it("Bloodied counts at 0 Hit Points, with dnd5e's threshold", () => {
    expect(isBloodiedHp({ value: 0, effectiveMax: 100 })).toBe(true);
    expect(isBloodiedHp({ value: 50, effectiveMax: 100 })).toBe(true);
    expect(isBloodiedHp({ value: 51, effectiveMax: 100 })).toBe(false);
    expect(isBloodiedHp({ value: 60, effectiveMax: 100, threshold: 75 })).toBe(true);
    expect(turnStartHealDue({ bloodied: true }, { hp: 50, max: 100 })).toBe(true);
    expect(turnStartHealDue({ bloodied: true }, { hp: 51, max: 100 })).toBe(false);
    expect(turnStartHealDue({ bloodied: true }, { hp: 0, max: 100 })).toBe(false);
  });
});
