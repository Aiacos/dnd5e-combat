import { describe, it, expect } from "vitest";
import { validateEntry, ENTRY_KEYS, STEP_TYPES } from "../module/scripts/core/content/content.mjs";
import { MOMENTS } from "../module/scripts/core/engine/triggers.mjs";
import { becameBloodied, droppedToZero, lockedExhaustion, validateExhaustionOnUse, exhaustionAfterUse, resourcesWithoutExhaustion }
  from "../module/scripts/core/health/hp-moments.mjs";
import { validateWeaponDamage, shotWeapon } from "../module/scripts/core/damage/weapon-damage.mjs";

const ACT = "TKCw9zTHRTkIqnAB";

describe("new moments (Arcana lot 8, F12)", () => {
  it("are known moments, with their meaning", () => {
    for ( const m of ["attackHits", "attackMisses", "dealsDamage", "becomesBloodied", "seesDrop"] ) expect(typeof MOMENTS[m], m).toBe("string");
  });

  it("a reaction declaration may hang on them", () => {
    for ( const on of ["attackHits", "attackMisses", "dealsDamage", "becomesBloodied", "seesDrop"] ) {
      expect(validateEntry({ triggers: [{ on, do: [{ type: "use", activity: ACT }] }] }), on).toEqual([]);
    }
  });

  it("becomes Bloodied: crossing half, not already below, not down to 0", () => {
    expect(becameBloodied({ value: 30 }, { value: 20 }, 40)).toBe(true);
    expect(becameBloodied({ value: 21 }, { value: 20 }, 40)).toBe(true);
    expect(becameBloodied({ value: 20 }, { value: 10 }, 40)).toBe(false);   // already Bloodied
    expect(becameBloodied({ value: 30 }, { value: 0 }, 40)).toBe(false);    // dropped to 0
    expect(becameBloodied({ value: 30 }, { value: 25 }, 40)).toBe(false);
    expect(becameBloodied({ value: 10 }, { value: 30 }, 40)).toBe(false);   // healed
    expect(becameBloodied(null, { value: 10 }, 40)).toBe(false);
    expect(becameBloodied({ value: 30 }, { value: 10 }, 0)).toBe(false);
  });

  it("drops to 0: from above, not already there", () => {
    expect(droppedToZero({ value: 5 }, { value: 0 })).toBe(true);
    expect(droppedToZero({ value: 0 }, { value: 0 })).toBe(false);
    expect(droppedToZero({ value: 5 }, { value: 1 })).toBe(false);
    expect(droppedToZero(undefined, { value: 0 })).toBe(false);
  });
});

describe("window steps (Arcana lot 8, F12): `use.cost`, `retarget`", () => {
  const miss = extra => ({ triggers: [{ on: "attackMisses", do: [{ type: "use", activity: ACT, ...extra }, { type: "retarget", within: 60, units: "ft" }] }] });

  it("retarget: at attackMisses, with a use; within and units", () => {
    expect(STEP_TYPES).toContain("retarget");
    expect(validateEntry(miss({ cost: "bonus" }))).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "isMissed", do: [{ type: "use", activity: ACT }, { type: "retarget", within: 60, units: "ft" }] }] }).join()).toMatch(/retarget/);
    expect(validateEntry({ triggers: [{ on: "attackMisses", do: [{ type: "use", activity: ACT }, { type: "retarget", within: 0, units: "ft" }] }] }).join()).toMatch(/retarget/);
    expect(validateEntry({ triggers: [{ on: "attackMisses", do: [{ type: "use", activity: ACT }, { type: "retarget", within: 60 }] }] }).join()).toMatch(/retarget/);
  });

  it("cost: bonus or action, never with free; absent as before", () => {
    expect(validateEntry(miss({ cost: "action" }))).toEqual([]);
    expect(validateEntry(miss({ cost: "reaction" })).join()).toMatch(/cost/);
    expect(validateEntry(miss({ cost: "bonus", free: true })).join()).toMatch(/cost/);
    expect(validateEntry({ triggers: [{ on: "isMissed", do: [{ type: "use", activity: ACT }] }] })).toEqual([]);
  });
});

describe("Exhaustion (Arcana lot 8, F8)", () => {
  it("locksExhaustion: a raise is kept at the current level; a fall goes through", () => {
    expect(ENTRY_KEYS).toContain("locksExhaustion");
    expect(validateEntry({ locksExhaustion: true })).toEqual([]);
    expect(validateEntry({ locksExhaustion: 1 }).join()).toMatch(/locksExhaustion/);
    expect(lockedExhaustion(1, 2)).toBe(1);
    expect(lockedExhaustion(0, 1)).toBe(0);
    expect(lockedExhaustion(3, 2)).toBe(2);
    expect(lockedExhaustion(2, 2)).toBe(2);
  });

  it("exhaustionOnUse: validation; one level less, never below 0", () => {
    expect(ENTRY_KEYS).toContain("exhaustionOnUse");
    expect(validateExhaustionOnUse({ item: "arcane-recovery" })).toEqual([]);
    expect(validateExhaustionOnUse({ item: "arcane-recovery", by: 2 })).toEqual([]);
    expect(validateExhaustionOnUse({ item: "" })).toHaveLength(1);
    expect(validateExhaustionOnUse({ item: "x", by: 0 })).toHaveLength(1);
    expect(validateExhaustionOnUse({ item: "x", extra: 1 })).toHaveLength(1);
    expect(exhaustionAfterUse(2, { item: "x" })).toBe(1);
    expect(exhaustionAfterUse(1, { item: "x", by: 2 })).toBe(0);
    expect(exhaustionAfterUse(0, { item: "x" })).toBe(0);
  });

  it("the Exhaustion the data consumes is left out of the consumption; nothing to leave out: null", () => {
    const targets = [{ type: "spellSlots", target: "1" }, { type: "attribute", target: "attributes.exhaustion" }, { type: "itemUses", target: "" }];
    expect(resourcesWithoutExhaustion(targets, true)).toEqual([0, 2]);
    expect(resourcesWithoutExhaustion(targets, [1, 2])).toEqual([2]);
    expect(resourcesWithoutExhaustion([{ type: "itemUses", target: "" }], true)).toBeNull();
    expect(resourcesWithoutExhaustion([], true)).toBeNull();
  });
});

describe("weaponDamage (Arcana lot 8, F13)", () => {
  it("validation", () => {
    expect(ENTRY_KEYS).toContain("weaponDamage");
    expect(validateWeaponDamage({ activity: ACT, ammunition: true })).toEqual([]);
    expect(validateWeaponDamage({ activity: ACT })).toEqual([]);
    expect(validateWeaponDamage({ activity: "x" })).toHaveLength(1);
    expect(validateWeaponDamage({ activity: ACT, ammunition: false })).toHaveLength(1);
  });

  it("the weapon: equipped, with an attack, firing ammunition when asked", () => {
    const weapons = [
      { id: "dagger", equipped: true, hasAttack: true, ammunition: false },
      { id: "longbow", equipped: true, hasAttack: true, ammunition: true },
      { id: "shortbow", equipped: false, hasAttack: true, ammunition: true }
    ];
    expect(shotWeapon({ ammunition: true }, weapons)).toBe("longbow");
    expect(shotWeapon({}, weapons)).toBe("dagger");
    expect(shotWeapon({ ammunition: true }, weapons.filter(w => w.id !== "longbow"))).toBeNull();
    expect(shotWeapon({ ammunition: true }, [])).toBeNull();
  });
});
