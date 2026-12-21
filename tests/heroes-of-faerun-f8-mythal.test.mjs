import { describe, expect, it } from "vitest";
import { burstScaling, mythalAbility, mythalOutcome, slotRefund } from "../module/scripts/core/items/mythal-table.mjs";
import { f8MythalKeyErrors } from "../module/scripts/core/content/keys-f8-mythal.mjs";
import { HEROES_OF_FAERUN_F8_MYTHAL } from "../module/scripts/content/heroes-of-faerun-f8-mythal.mjs";

describe("Mythal Touched: the d20 table", () => {
  it("maps every total to its band", () => {
    const at = n => mythalOutcome(n);
    expect([1, 2].map(at)).toEqual(["burst", "burst"]);
    expect([3, 7].map(at)).toEqual(["link", "link"]);
    expect([8, 10].map(at)).toEqual(["gravity", "gravity"]);
    expect([11, 13].map(at)).toEqual(["stun", "stun"]);
    expect([14, 17].map(at)).toEqual(["armor", "armor"]);
    expect([18, 19].map(at)).toEqual(["blaze", "blaze"]);
    expect(at(20)).toBe("dissipate");
    expect([0, 21, null, "x"].map(at)).toEqual([null, null, null, null]);
  });

  it("reads the ability the feat increased, else the best modifier", () => {
    expect(mythalAbility({ wis: 1 }, { int: 5 })).toBe("wis");
    expect(mythalAbility(null, { int: 1, wis: 3, cha: 2 })).toBe("wis");
    expect(mythalAbility({}, {})).toBe("int");
  });

  it("scales the burst by the spell level; a cantrip deals nothing (Q5 A)", () => {
    expect(burstScaling(0)).toBeNull();
    expect(burstScaling(1)).toBe(0);
    expect(burstScaling(3)).toBe(2);
  });

  it("gives back the slot a usage card spent", () => {
    expect(slotRefund([{ keyPath: "system.spells.spell2.spent", delta: 1 }], () => 2)).toEqual({ "system.spells.spell2.spent": 1 });
    expect(slotRefund([{ keyPath: "system.spells.pact.value", delta: -1 }], () => 0)).toEqual({ "system.spells.pact.value": 1 });
    expect(slotRefund([{ keyPath: "system.uses.spent", delta: 1 }], () => 0)).toBeNull();
    expect(slotRefund(null, () => 0)).toBeNull();
    // never above the slot's maximum
    expect(slotRefund([{ keyPath: "system.spells.spell2.value", delta: -1 }], () => 2, () => 2)).toEqual({ "system.spells.spell2.value": 2 });
  });
});

describe("Mythal Touched: the content key", () => {
  it("accepts the shipped declaration and refuses a malformed one", () => {
    expect(f8MythalKeyErrors(HEROES_OF_FAERUN_F8_MYTHAL["mythal-touched"], "x.")).toEqual([]);
    expect(f8MythalKeyErrors({ mythalTable: { activity: "dasMythalWard001" } }, "x.")).toHaveLength(1);
    expect(f8MythalKeyErrors({}, "x.")).toEqual([]);
  });
});
