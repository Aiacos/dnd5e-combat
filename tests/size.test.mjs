import { describe, it, expect } from "vitest";
import { shiftSize } from "../module/scripts/core/movement/size.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];

describe("changer de taille (§16.58)", () => {
  it("shifts by that many categories, bounded at the extremes", () => {
    expect(shiftSize("med", 1, SIZES)).toBe("lg");
    expect(shiftSize("med", -1, SIZES)).toBe("sm");
    expect(shiftSize("grg", 1, SIZES)).toBe("grg");
    expect(shiftSize("tiny", -2, SIZES)).toBe("tiny");
    expect(shiftSize("sm", 3, SIZES)).toBe("huge");
  });
  it("taille inconnue : rien", () => {
    expect(shiftSize("colossal", 1, SIZES)).toBe(null);
  });
  it("schema: { effect id: steps }, non-zero integer from -5 to 5", () => {
    expect(validateEntry({ resize: { Wi2E10l7n6Ka8k6u: 1, NXdtOxX4HvPeodml: -1 } }, { facts: {} })).toEqual([]);
    expect(validateEntry({ resize: { court: 1, NXdtOxX4HvPeodml: 0 } }, { facts: {} }))
      .toEqual(["resize.court: effect id (16 characters)", "resize.NXdtOxX4HvPeodml: non-zero integer, from -5 to 5"]);
  });
});
