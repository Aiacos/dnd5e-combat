import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

// §371: `endurance` — true ("Relentless Endurance"), or what follows staying at 1 HP (effect, Temporary Hit Points, uses restored).
describe("endurance content", () => {
  it("true stays valid", () => expect(validateEntry({ endurance: true })).toEqual([]));

  it("effect, Temporary Hit Points and restored uses", () => {
    expect(validateEntry({ endurance: { effect: "abcdefghijklmnop", tempHp: "floor(@attributes.hp.max / 2)", restores: ["resource-item"] } })).toEqual([]);
    expect(validateEntry({ endurance: { tempHp: "5" } })).toEqual([]);
  });

  it("refuses the rest", () => {
    for ( const bad of [false, {}, { effect: "court" }, { tempHp: "" }, { restores: [] }, { restores: [""] }, { other: 1 }] ) {
      expect(validateEntry({ endurance: bad }).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
});
