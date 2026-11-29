import { describe, it, expect } from "vitest";
import { spellWeaponGrip, wieldingHands } from "../module/scripts/core/hands.mjs";

// §567: a spell weapon (Flame Blade, Produce Flame) needs a free hand — else the caster puts something away, or does not cast.
const sword = { id: "sword", name: "Longsword", hands: 1, armament: true };
const shield = { id: "shield", name: "Shield", hands: 1, armament: true };
const greatsword = { id: "great", name: "Greatsword", hands: 2, twoHanded: true, armament: true };
const torch = { id: "torch", name: "Torch", hands: 1 };

describe("spellWeaponGrip (§567)", () => {
  it("a free hand: nothing to ask", () => {
    expect(spellWeaponGrip([])).toEqual({ free: true, choices: [] });
    expect(spellWeaponGrip([sword])).toEqual({ free: true, choices: [] });
  });
  it("weapon and shield: either can be put away", () => {
    expect(spellWeaponGrip([sword, shield])).toEqual({ free: false, choices: [sword, shield] });
  });
  it("a two-handed weapon takes both hands: only it can be put away (user's decision, 2026-11-29)", () => {
    expect(wieldingHands(greatsword)).toBe(2);
    expect(spellWeaponGrip([greatsword])).toEqual({ free: false, choices: [greatsword] });
    expect(spellWeaponGrip([greatsword, torch])).toEqual({ free: false, choices: [greatsword] });
  });
  it("three one-handed objects: putting one away frees no hand", () => {
    expect(spellWeaponGrip([sword, shield, torch])).toEqual({ free: false, choices: [] });
  });
});
