import { describe, it, expect } from "vitest";
import { attackModifiers } from "../module/scripts/core/effects/conditions.mjs";
import { hitDiceDamageOffered } from "../module/scripts/core/damage/hit-dice-damage.mjs";
import { effectHolds } from "../module/scripts/core/characters/feats.mjs";

describe("Heroes of Faerun F8 B2 pure rules", () => {
  it("Headlock: a gripped target gives its attackers a situational Advantage", () => {
    const out = attackModifiers({ attacker: [], target: [], headlock: true });
    expect(out.advantage.some(a => a.key === "headlock")).toBe(true);
    expect(attackModifiers({ attacker: [], target: [] }).advantage.some(a => a.key === "headlock")).toBe(false);
  });

  it("Spellfire Adept: Hit Dice are offered only on a cast that deals the named damage type", () => {
    const rule = { max: 2, oncePerTurn: true, damageType: "radiant" };
        expect(hitDiceDamageOffered(rule, { isSpell: true, damageTypes: ["radiant"] }, { available: 3 })).toBe(true);
    expect(hitDiceDamageOffered(rule, { isSpell: true, damageTypes: ["cold"] }, { available: 3 })).toBe(false);
  });

  it("Faerie Trod Trotter: the `disengaged` condition holds only after Disengage", () => {
    expect(effectHolds({ disengaged: true }, { disengaged: true })).toBe(true);
    expect(effectHolds({ disengaged: true }, { disengaged: false })).toBe(false);
  });
});
