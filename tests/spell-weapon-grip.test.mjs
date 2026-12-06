import { describe, it, expect } from "vitest";
import { spellWeaponGrip, spellWeaponHeld, wieldingHands } from "../module/scripts/core/hands.mjs";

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

// §640: another spell weapon in hand (a Produce Flame flame when Flame Blade is cast) holds a hand too — never the spell being cast.
describe("spellWeaponHeld (§640)", () => {
  const flame = { itemId: "flame", name: "Produce Flame" };
  const blade = { itemId: "blade", name: "Flame Blade" };
  const heldFlame = { id: "flame", name: "Produce Flame", hands: 1, spellWeapon: true };
  it("adds the other active spell weapons, marked", () => {
    expect(spellWeaponHeld([sword], [flame], "blade")).toEqual([sword, heldFlame]);
  });
  it("leaves out a spell weapon of the spell being cast (cast again: no new hand, §567)", () => {
    expect(spellWeaponHeld([sword], [blade], "blade")).toEqual([sword]);
    expect(spellWeaponHeld([], [flame, blade], "blade")).toEqual([heldFlame]);
  });
  it("tolerates missing lists", () => {
    expect(spellWeaponHeld(null, null, null)).toEqual([]);
  });
  it("flame and an object: Flame Blade asks, either can be put away", () => {
    expect(spellWeaponGrip(spellWeaponHeld([sword], [flame], "blade"))).toEqual({ free: false, choices: [sword, heldFlame] });
  });
  it("the flame alone: a hand is free", () => {
    expect(spellWeaponGrip(spellWeaponHeld([], [flame], "blade"))).toEqual({ free: true, choices: [] });
  });
  it("Produce Flame cast again with its flame and an object in hand: nothing to ask", () => {
    expect(spellWeaponGrip(spellWeaponHeld([sword], [flame], "flame"))).toEqual({ free: true, choices: [] });
  });
});
