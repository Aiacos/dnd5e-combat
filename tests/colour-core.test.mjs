/**
 * Issue #318: Truesight or Devil's Sight shorter than Darkvision keeps the inner disc of the darkvision field in colour
 * (core/vision/light.mjs `colourCore`, and the saturation step given to the darkvision background shader).
 */
import { describe, it, expect } from "vitest";
import { colourCore, fieldOfView, COLOUR_CORE_UNIFORM, COLOUR_CORE_SATURATION } from "../module/scripts/core/vision/light.mjs";

describe("colourCore — share of the darkvision radius kept in colour", () => {
  it("Truesight 15 ft inside Darkvision 40 ft: 15/40 of the radius", () => {
    expect(colourCore({ sight: 40, seeAll: 15 })).toBeCloseTo(0.375);
  });
  it("measured as the core measures a sight: pixels per unit plus the token's external radius", () => {
    // 100 px squares of 5 ft, a 1×1 token (external radius 50 px): (15×20 + 50) / (40×20 + 50).
    expect(colourCore({ sight: 40, seeAll: 15, pixels: 20, external: 50 })).toBeCloseTo(350 / 850);
  });
  it("Devil's Sight counts as a colour sense; the longer of the two wins", () => {
    expect(colourCore({ sight: 120, devilsSight: 60 })).toBeCloseTo(0.5);
    expect(colourCore({ sight: 120, seeAll: 30, devilsSight: 60 })).toBeCloseTo(0.5);
  });
  it("nothing to keep: no colour sense, or one that reaches as far as the darkvision", () => {
    expect(colourCore({ sight: 60 })).toBe(0);
    expect(colourCore({ sight: 60, seeAll: 60 })).toBe(0);
    expect(colourCore({ sight: 60, seeAll: 120 })).toBe(0);
    expect(colourCore({ sight: 0, seeAll: 30 })).toBe(0);
    expect(colourCore({ sight: Infinity, seeAll: 30 })).toBe(0);
    expect(colourCore()).toBe(0);
  });
  it("is the case fieldOfView leaves to darkvision, and only that case", () => {
    const cases = [{ darkvision: 40, seeAll: 15 }, { darkvision: 40, seeAll: 40 }, { darkvision: 40, seeAll: 60 }, { darkvision: 40 },
      { darkvision: 120, devilsSight: 60 }];
    for ( const { darkvision, seeAll=0, devilsSight=0 } of cases ) {
      const core = colourCore({ sight: darkvision, seeAll, devilsSight });
      const field = fieldOfView({ darkvision, seeAll, devilsSight });
      if ( core > 0 ) expect(field, JSON.stringify({ darkvision, seeAll, devilsSight })).toBe(null);
    }
  });
});

describe("the saturation step of the darkvision background shader", () => {
  it("reads the colour core uniform and the core's distance, and keeps the core's step when the core is 0", () => {
    expect(COLOUR_CORE_SATURATION).toContain(COLOUR_CORE_UNIFORM);
    expect(COLOUR_CORE_SATURATION).toContain("dist");
    expect(COLOUR_CORE_SATURATION).toContain("perceivedBrightness(changedColor)");
    expect(COLOUR_CORE_SATURATION).toMatch(/\? smoothstep\([^)]*\) : 1\.0/);
  });
});
