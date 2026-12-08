import { describe, it, expect } from "vitest";
import { spellWeaponGrip, allHeld, replacedSpellWeapon, somaticBlocked, wieldingHands } from "../module/scripts/core/spells/hands.mjs";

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

// §640, §642: the one list of what holds a hand — another spell weapon in hand (a Produce Flame flame when Flame Blade is cast), never
// the spell being cast; a creature grappled by hand, never a choice.
describe("allHeld (§640, §642)", () => {
  const flame = { itemId: "flame", name: "Produce Flame" };
  const blade = { itemId: "blade", name: "Flame Blade" };
  const heldFlame = { id: "flame", name: "Produce Flame", hands: 1, armament: true, spellWeapon: true };
  const heldBlade = { id: "blade", name: "Flame Blade", hands: 1, armament: true, spellWeapon: true };
  const ogre = { id: "mark", name: "Grappling: Ogre" };
  const heldOgre = { id: "mark", name: "Grappling: Ogre", hands: 1, grapple: true, fixed: true };
  const held = (casting, weapons, except, grapples=[]) => allHeld({ casting, weapons, grapples, except });
  it("adds the other active spell weapons, marked, as weapons in hand", () => {
    expect(held([sword], [flame], "blade")).toEqual([sword, heldFlame]);
  });
  it("leaves out a spell weapon of the spell being cast (cast again: no new hand, §567)", () => {
    expect(held([sword], [blade], "blade")).toEqual([sword]);
    expect(held([], [flame, blade], "blade")).toEqual([heldFlame]);
  });
  it("without a spell being cast, every spell weapon counts", () => {
    expect(held([], [flame, blade], null)).toEqual([heldFlame, heldBlade]);
  });
  it("tolerates missing lists", () => {
    expect(allHeld()).toEqual([]);
    expect(allHeld({ casting: null, weapons: null, grapples: null })).toEqual([]);
  });
  it("flame and an object: Flame Blade asks, either can be put away", () => {
    expect(spellWeaponGrip(held([sword], [flame], "blade"))).toEqual({ free: false, choices: [sword, heldFlame] });
  });
  it("the flame alone: a hand is free", () => {
    expect(spellWeaponGrip(held([], [flame], "blade"))).toEqual({ free: true, choices: [] });
  });
  it("Produce Flame cast again with its flame and an object in hand: nothing to ask", () => {
    expect(spellWeaponGrip(held([sword], [flame], "flame"))).toEqual({ free: true, choices: [] });
  });
  it("a creature grappled by hand holds a hand and is never a choice", () => {
    expect(held([sword], [], "blade", [ogre])).toEqual([sword, heldOgre]);
    expect(spellWeaponGrip(held([sword], [], "blade", [ogre]))).toEqual({ free: false, choices: [sword] });
    expect(spellWeaponGrip(held([], [], "blade", [ogre]))).toEqual({ free: true, choices: [] });
  });
  it("two creatures grappled by hand: nothing can be put away (cast anyway, or not)", () => {
    expect(spellWeaponGrip(held([], [], "blade", [ogre, { id: "m2", name: "Grappling: Orc" }]))).toEqual({ free: false, choices: [] });
  });

  // §642 (user's decision, 2026-12-06): a spell weapon in hand takes a hand for the Somatic component, and is a weapon for War Caster.
  const cast = (h, extra={}) => somaticBlocked({ spell: true, somatic: true, held: h, ...extra });
  it("Somatic component: shield + flame is two hands full", () => {
    expect(cast(held([shield], [flame], "fire-bolt"))).toEqual({ items: ["Shield", "Produce Flame"] });
    expect(cast(held([], [flame], "fire-bolt"))).toBeNull();
  });
  it("… the spell's own weapon takes no hand (its attack, its recast)", () => {
    expect(cast(held([shield], [flame], "flame"))).toBeNull();
  });
  it("War Caster covers a spell weapon in hand, not a grappled creature nor a torch", () => {
    expect(cast(held([shield], [blade], "fire-bolt"), { freeSomatic: true })).toBeNull();
    expect(cast(held([sword], [flame], "fire-bolt"), { freeSomatic: true })).toBeNull();
    expect(cast(held([sword], [], "fire-bolt", [ogre]), { freeSomatic: true })).not.toBeNull();
    expect(cast(held([torch], [flame], "fire-bolt"), { freeSomatic: true })).not.toBeNull();
  });
  it("a Shield that bears the emblem is a held focus: S + M passes, S alone does not", () => {
    const emblem = { ...shield, focus: true };
    expect(cast([sword, emblem], { material: true })).toBeNull();
    expect(cast([sword, emblem], { material: false })).not.toBeNull();
    expect(cast([sword, shield], { material: true })).not.toBeNull();
  });
});

// §642: the hands rule off (an NPC by default) — a spell weapon cast with both hands full replaces another spell weapon in hand.
describe("replacedSpellWeapon (§642)", () => {
  const flame = { itemId: "flame", name: "Produce Flame" };
  it("flame + sword: the flame is replaced", () => {
    expect(replacedSpellWeapon(allHeld({ casting: [sword], weapons: [flame], except: "blade" }))).toBe("flame");
  });
  it("a hand free, or no other spell weapon: nothing", () => {
    expect(replacedSpellWeapon(allHeld({ casting: [], weapons: [flame], except: "blade" }))).toBeNull();
    expect(replacedSpellWeapon([sword, shield])).toBeNull();
  });
  it("the spell cast again: nothing", () => {
    expect(replacedSpellWeapon(allHeld({ casting: [sword], weapons: [flame], except: "flame" }))).toBeNull();
  });
});
