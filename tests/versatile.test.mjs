import { describe, it, expect } from "vitest";
import { versatileGrip } from "../module/scripts/core/attack/attack.mjs";
import { otherHandBusy } from "../module/scripts/core/spells/hands.mjs";

const modes = ["oneHanded", "twoHanded", "thrown"];
describe("§149 : arme Polyvalente, la prise", () => {
  it("l'autre main libre : à deux mains (sans mode, ou à une main par défaut / mémoire)", () => {
    expect(versatileGrip({ mode: null, modes, explicit: false, otherHandBusy: false })).toBe("twoHanded");
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: false })).toBe("twoHanded");
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: false })).toBe(null);
  });
  it("l'autre main prise : à une main, même si la mémoire disait deux mains", () => {
    expect(versatileGrip({ mode: "twoHanded", modes, explicit: false, otherHandBusy: true })).toBe("oneHanded");
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: false, otherHandBusy: true })).toBe(null);
  });
  it("un choix du joueur, un lancer, une arme sans prise à deux mains : rien ne change", () => {
    expect(versatileGrip({ mode: "oneHanded", modes, explicit: true, otherHandBusy: false })).toBe(null);
    expect(versatileGrip({ mode: "thrown", modes, explicit: false, otherHandBusy: false })).toBe(null);
    expect(versatileGrip({ mode: null, modes: ["oneHanded"], explicit: false, otherHandBusy: false })).toBe(null);
  });

  it("§151 : dégâts à deux mains vides — reste à une main, même si dnd5e se souvenait des deux mains", () => {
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
