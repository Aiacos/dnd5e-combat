/** Issue #172: Elemental Attunement — its content key, and the reach it gives (adapter/characters/attunement.mjs). */
import { describe, expect, it } from "vitest";
import { monkKeyErrors } from "../module/scripts/core/content/keys-monk.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const RULE = CONTENT["elemental-attunement"].attunedStrike;

describe("attunedStrike: validation", () => {
  it("accepts the shipped rule, and an entry without it", () => {
    expect(monkKeyErrors({ attunedStrike: RULE }, "")).toEqual([]);
    expect(monkKeyErrors({}, "")).toEqual([]);
  });
  it("refuses a missing or wrong part, and an unknown key", () => {
    for ( const wrong of [{ reach: { value: 0, units: "ft" } }, { types: [] }, { save: "short" }, { move: null }, { extra: 1 }] ) {
      expect(monkKeyErrors({ attunedStrike: { ...RULE, ...wrong } }, ""), JSON.stringify(wrong)).toHaveLength(1);
    }
  });
});
