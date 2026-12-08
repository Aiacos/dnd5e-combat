import { describe, expect, it } from "vitest";
import { asHealing, healingTypeOf } from "../module/scripts/core/health/healing-types.mjs";

// dnd5e 6.x `CONFIG.DND5E.healingTypes` keys (config.mjs).
const KEYS = ["healing", "temphp", "maximum"];

describe("Core#353: a heal's rolled parts are healing types", () => {
  it("a dnd5e healing type is kept", () => {
    for ( const k of KEYS ) expect(healingTypeOf(k, KEYS)).toBe(k);
  });
  it("a key in another case is that key (D&D Beyond Importer's `tempHP`)", () => {
    expect(healingTypeOf("tempHP", KEYS)).toBe("temphp");
    expect(healingTypeOf("Healing", KEYS)).toBe("healing");
    expect(healingTypeOf("MAXIMUM", KEYS)).toBe("maximum");
  });
  it("anything else is healing, never damage", () => {
    for ( const t of [undefined, null, "", "fire", "temporary"] ) expect(healingTypeOf(t, KEYS)).toBe("healing");
  });
  it("only the wrong parts change, and they are reported", () => {
    const parts = [{ type: "healing", value: 3 }, { type: "tempHP", value: 4, properties: new Set() }, { value: 1 }];
    const { parts: out, corrected } = asHealing(parts, KEYS);
    expect(out[0]).toBe(parts[0]);
    expect(out[1]).toMatchObject({ type: "temphp", value: 4 });
    expect(out[2]).toMatchObject({ type: "healing", value: 1 });
    expect(corrected).toEqual([{ from: "tempHP", to: "temphp" }, { from: null, to: "healing" }]);
    expect(parts[1].type).toBe("tempHP");
  });
  it("nothing to read, nothing to correct", () => {
    expect(asHealing(null, KEYS)).toEqual({ parts: [], corrected: [] });
  });
});
