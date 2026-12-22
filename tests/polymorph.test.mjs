import { describe, it, expect } from "vitest";
import { formLimit, polymorphRefusal, polymorphedTargets } from "../module/scripts/core/spells/polymorph.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("Polymorph (#463)", () => {
  it("the limit is the target's Challenge Rating, else its level", () => {
    expect(formLimit({ cr: 0.25, level: 0 })).toBe(0.25);
    expect(formLimit({ cr: 0, level: 5 })).toBe(0);
    expect(formLimit({ cr: null, level: 5 })).toBe(5);
    expect(formLimit({ level: 3 })).toBe(3);
    expect(formLimit({})).toBe(0);
  });

  it("the form is a Beast with a Challenge Rating within the limit", () => {
    const limits = { maxCr: 1, types: ["beast"] };
    expect(polymorphRefusal({ cr: 1, type: "beast" }, limits)).toBe(null);
    expect(polymorphRefusal({ cr: 0, type: "beast" }, limits)).toBe(null);
    expect(polymorphRefusal({ cr: 2, type: "beast" }, limits)).toBe("cr");
    expect(polymorphRefusal({ cr: 1, type: "fiend" }, limits)).toBe("type");
    for ( const cr of [null, undefined, ""] ) expect(polymorphRefusal({ cr, type: "beast" }, limits)).toBe("noCr");
  });

  it("only the targets that failed are transformed, willing ones included", () => {
    const willing = { name: "a", save: { success: false, total: null, auto: "willing" } };
    const failed = { name: "b", save: { success: false, total: 4 } };
    const saved = { name: "c", save: { success: true, total: 20 } };
    expect(polymorphedTargets({ targets: [willing, failed, saved, { ...failed, unaffected: true }, { name: "d", save: null }] })).toEqual([willing, failed]);
    expect(polymorphedTargets(null)).toEqual([]);
  });

  it("content key: on Polymorph alone, true or absent", () => {
    expect(CONTENT.polymorph.transformsOnFail).toBe(true);
    expect(CONTENT["true-polymorph"]?.transformsOnFail).toBeUndefined();
    expect(validateEntry({ transformsOnFail: true })).toEqual([]);
    expect(validateEntry({ transformsOnFail: "beast" })).toHaveLength(1);
  });
});
