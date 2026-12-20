import { describe, it, expect } from "vitest";
import { woundLeavesBloodied } from "../module/scripts/core/health/wounds.mjs";
import { usageLimitIssues } from "../module/scripts/core/turn/limits.mjs";
import { validateFaerunF8A } from "../module/scripts/core/content/faerun-f8-a.mjs";
import { takesBasic } from "../module/scripts/core/turn/turn.mjs";

const errorsOf = entry => { const e = []; validateFaerunF8A(entry, "", e); return e; };

describe("Heroes of Faerun F8-A", () => {
  it("a wound that leaves the creature Bloodied and not killed outright opens Bloodthirst's window", () => {
    expect(woundLeavesBloodied({ value: 30 }, { value: 20 }, { bloodied: true })).toBe(true);
    expect(woundLeavesBloodied({ value: 30 }, { value: 21 }, { bloodied: false })).toBe(false);   // above half
    expect(woundLeavesBloodied({ value: 12 }, { value: 8 }, { bloodied: true })).toBe(true);      // already Bloodied: every wound counts
    expect(woundLeavesBloodied({ value: 12 }, { value: 0 }, { bloodied: true })).toBe(false);     // dies at 0: killed outright
    expect(woundLeavesBloodied({ value: 12 }, { value: 0 }, { bloodied: true, survivesZero: true })).toBe(true);   // goes down, does not die
    expect(woundLeavesBloodied({ value: 12 }, { value: 15 }, { bloodied: true })).toBe(false);    // healed
  });

  it("noArmor refuses a use while armor or a Shield is worn, and only then", () => {
    const state = { inCombat: false, ownTurn: true, usedThisTurn: false, remaining: null };
    expect(usageLimitIssues({ noArmor: true }, { ...state, armored: true })).toEqual(["armored"]);
    expect(usageLimitIssues({ noArmor: true }, { ...state, armored: false })).toEqual([]);
    expect(usageLimitIssues({}, { ...state, armored: true })).toEqual([]);
  });

  it("validates the keys of the lot", () => {
    expect(errorsOf({ noDisengage: { mark: "hunters-mark" }, endsWhen: { with: "hunters-mark", shield: true, twoHanded: true }, regainOnSlotRecovery: 1 })).toEqual([]);
    expect(errorsOf({ noDisengage: {} }).length).toBe(1);
    expect(errorsOf({ noDisengage: { mark: "x", other: 1 } }).length).toBe(1);
    expect(errorsOf({ endsWhen: { shield: false } }).length).toBe(1);
    expect(errorsOf({ endsWhen: { with: "" } }).length).toBe(1);
    expect(errorsOf({ regainOnSlotRecovery: 0 }).length).toBe(1);
    expect(errorsOf({ afterTeleport: { options: [{ activity: "zCvB8S8dLyBQLvP7", item: "bloodthirst", pick: true }] } })).toEqual([]);
    expect(errorsOf({ afterTeleport: { options: [{ activity: "zCvB8S8dLyBQLvP7", item: 3 }] } }).length).toBe(1);
    expect(errorsOf({ afterTeleport: { options: [{ activity: "zCvB8S8dLyBQLvP7", pick: false }] } }).length).toBe(1);
    expect(errorsOf({ aura: { chosenResistance: { types: ["fire"], activity: "FhUfg55W7NaY6q2y" } } })).toEqual([]);
    expect(errorsOf({ aura: { chosenResistance: { types: [], activity: "FhUfg55W7NaY6q2y" } } }).length).toBe(1);
  });

  it("takesBasic is the generic form of takesDash", () => {
    expect(takesBasic("disengage", "disengage")).toBe(true);
    expect(takesBasic("disengage", "dash")).toBe(false);
  });
});
