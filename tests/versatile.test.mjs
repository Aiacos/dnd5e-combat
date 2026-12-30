import { describe, it, expect } from "vitest";
import { versatileGrip, swungWithTwoHands } from "../module/scripts/core/attack/attack.mjs";
import { otherHandBusy } from "../module/scripts/core/spells/hands.mjs";

const modes = ["oneHanded", "twoHanded", "thrown"];
describe("§149: Versatile weapon, the grip", () => {
  it("the other hand free: two-handed (without a mode, or one-handed by default / memory)", () => {
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false })).toBe("twoHanded");
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: false })).toBe("twoHanded");
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: false })).toBe(null);
  });
  it("the other hand taken: one-handed, even if memory said two-handed", () => {
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: true })).toBe("oneHanded");
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: true })).toBe(null);
  });
  it("a player's choice, a throw, a weapon without a two-handed grip: nothing changes", () => {
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: true, otherHandBusy: false })).toBe(null);
    expect(versatileGrip({ mode: "thrown", modes, explicit: false, otherHandBusy: false })).toBe(null);
    expect(versatileGrip({ mode: null, modes: ["oneHanded"], explicit: false, otherHandBusy: false })).toBe(null);
  });

  it("§151: two-handed damage with empty hands — stays one-handed, even if dnd5e remembered two-handed", () => {
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false, twoHandedDamage: false })).toBe("oneHanded");
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: false, twoHandedDamage: false })).toBe("oneHanded");
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: false, twoHandedDamage: false })).toBe(null);
  });
});

describe("§149, §584: below Full automation, the player chooses", () => {
  it("no grip is imposed: dnd5e's choice (window or memory) stays", () => {
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: false, auto: false })).toBe(null);
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: true, auto: false })).toBe(null);
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false, prefersOneHand: true, auto: false })).toBe(null);
  });
  it("§151 still holds: an empty two-handed damage goes back to one hand", () => {
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: false, twoHandedDamage: false, auto: false })).toBe("oneHanded");
  });
});

describe("§149, §584: the other hand, from the one list of what is held", () => {
  const staff = { id: "staff", name: "Quarterstaff", hands: 1, armament: true, focus: true };
  it("the attacking weapon alone: free", () => {
    expect(otherHandBusy([staff], "staff")).toBe(false);
    expect(otherHandBusy([], "staff")).toBe(false);
  });
  it("a lit torch, a held orb, a spell weapon, a creature grappled by hand, a shield: busy", () => {
    for ( const h of [{ id: "torch", name: "Torch", hands: 1 }, { id: "orb", name: "Orb", hands: 1, focus: true },
      { id: "blade", name: "Flame Blade", hands: 1 }, { id: "mark", name: "Grappling: Goblin", hands: 1 },
      { id: "shield", name: "Shield", hands: 1, armament: true }] ) expect(otherHandBusy([staff, h], "staff")).toBe(true);
  });
});

describe("#519: the grip an attack is rolled with", () => {
  const versatile = new Set(["ver"]);
  it("a Versatile weapon: two hands only when rolled so", () => {
    expect(swungWithTwoHands({ mode: "twoHanded", properties: versatile })).toBe(true);
    expect(swungWithTwoHands({ mode: "oneHanded", properties: versatile })).toBe(false);
    expect(swungWithTwoHands({ mode: "offhand", properties: versatile })).toBe(false);
    expect(swungWithTwoHands({ mode: undefined, properties: versatile })).toBe(false);
  });
  it("a Two-Handed weapon: always, except thrown", () => {
    expect(swungWithTwoHands({ mode: undefined, properties: new Set(["two"]) })).toBe(true);
    expect(swungWithTwoHands({ mode: "twoHanded", properties: new Set(["two"]) })).toBe(true);
    expect(swungWithTwoHands({ mode: "thrown", properties: new Set(["two"]) })).toBe(false);
  });
});
