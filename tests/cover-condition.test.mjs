import { describe, it, expect } from "vitest";
import { COVER_STATUS, statusCoverOf, conditionCover, coverAcBonus, forcedCover } from "../module/scripts/core/attack/cover.mjs";
import { coverLeft } from "../module/scripts/core/characters/feats.mjs";
import { coverSaveBonus } from "../module/scripts/core/attack/save-cover.mjs";
import { coverPreviewText } from "../module/scripts/core/attack/cover-preview.mjs";

// §624: a cover condition on the target replaces the calculation; "No cover" means none at all.
describe("cover conditions: which one counts", () => {
  it("no cover condition: nothing stated, the calculation runs", () => {
    expect(statusCoverOf(null)).toBe(null);
    expect(statusCoverOf([])).toBe(null);
    expect(statusCoverOf(new Set(["prone", "blinded"]))).toBe(null);
  });
  it("one condition: its degree", () => {
    expect(statusCoverOf([COVER_STATUS.none])).toBe("none");
    expect(statusCoverOf(["coverHalf"])).toBe("half");
    expect(statusCoverOf(new Set(["coverThreeQuarters"]))).toBe("threeQuarters");
    expect(statusCoverOf(["coverTotal", "prone"])).toBe("total");
  });
  it("several at once: \"No cover\" wins, otherwise the highest", () => {
    expect(statusCoverOf(["coverHalf", "coverTotal"])).toBe("total");
    expect(statusCoverOf(["coverHalf", "coverThreeQuarters"])).toBe("threeQuarters");
    expect(statusCoverOf(["coverTotal", "coverNone", "coverHalf"])).toBe("none");
  });
  it("the id of \"No cover\" is coverNone, beside dnd5e's three", () => {
    expect(COVER_STATUS).toEqual({ none: "coverNone", half: "coverHalf", threeQuarters: "coverThreeQuarters", total: "coverTotal" });
  });
});

describe("cover conditions: the cover object and the AC", () => {
  it("is shaped like a calculated cover, marked manual", () => {
    expect(conditionCover("half", 2)).toEqual({ degree: "half", bonus: 2, byCreature: false, sources: ["manual"], zone: null, manual: true, inAc: 2 });
    expect(conditionCover("none")).toMatchObject({ degree: "none", bonus: 0, manual: true, inAc: 0 });
    expect(conditionCover("total", undefined)).toMatchObject({ degree: "total", bonus: null, inAc: 0 });
  });
  it("a calculated cover adds its bonus to the sheet's AC; none adds nothing; total cannot be hit", () => {
    expect(coverAcBonus(null)).toBe(0);
    expect(coverAcBonus({ degree: "half", bonus: 2 })).toBe(2);
    expect(coverAcBonus({ degree: "threeQuarters", bonus: 5 })).toBe(5);
    expect(coverAcBonus({ degree: "total", bonus: null })).toBe(null);
  });
  it("a Half / Three-Quarters condition adds nothing more: dnd5e already has it in the AC", () => {
    expect(coverAcBonus(conditionCover("half", 2))).toBe(0);
    expect(coverAcBonus(conditionCover("threeQuarters", 5))).toBe(0);
    // AC overridden on the sheet: dnd5e added nothing, the engine adds the bonus.
    expect(coverAcBonus(conditionCover("half", 0))).toBe(2);
  });
  it("\"No cover\" stacked on a Half Cover effect takes dnd5e's +2 back", () => {
    expect(coverAcBonus(conditionCover("none", 2))).toBe(-2);
    expect(coverAcBonus(conditionCover("none", 0))).toBe(0);
  });
  it("a forced attack against a Total Cover condition is rolled against three-quarters (+5)", () => {
    const forced = forcedCover(conditionCover("total", 0));
    expect(forced).toMatchObject({ degree: "threeQuarters", bonus: 5, manual: true, forced: true });
    expect(coverAcBonus(forced)).toBe(5);
  });
});

describe("cover conditions and what ignores cover (Sharpshooter, Spell Sniper)", () => {
  it("an ignored Half / Three-Quarters condition gives back the bonus dnd5e put in the AC", () => {
    const left = coverLeft(conditionCover("half", 2), true);
    expect(left).toMatchObject({ degree: "none", bonus: 0, manual: true, ignoredDegree: "half" });
    expect(coverAcBonus(left)).toBe(-2);
    expect(coverAcBonus(coverLeft(conditionCover("threeQuarters", 5), true))).toBe(-5);
  });
  it("\"half\" only ignores Half Cover; Total Cover and \"No cover\" are left as they are", () => {
    const threeQuarters = conditionCover("threeQuarters", 5);
    expect(coverLeft(threeQuarters, "half")).toBe(threeQuarters);
    const total = conditionCover("total");
    expect(coverLeft(total, true)).toBe(total);
    const none = conditionCover("none");
    expect(coverLeft(none, true)).toBe(none);
  });
  it("an ignored condition the sheet does not count (AC overridden) simply disappears, like a calculated cover", () => {
    expect(coverLeft(conditionCover("half", 0), true)).toBe(null);
  });
});

describe("cover conditions and Dexterity saving throws", () => {
  it("the engine adds nothing to the save for a condition: dnd5e already adds its bonus", () => {
    expect(coverSaveBonus(conditionCover("half", 2))).toBe(0);
    expect(coverSaveBonus(conditionCover("threeQuarters", 5))).toBe(0);
    expect(coverSaveBonus(conditionCover("none", 0))).toBe(0);
    expect(coverSaveBonus(conditionCover("none", 2))).toBe(0);
    expect(coverSaveBonus(conditionCover("total"))).toBe(0);
  });
});

describe("cover conditions in the preview text", () => {
  const t = (key, data) => data ? `${key}${JSON.stringify(data)}` : key;
  const base = { degree: "none", bonus: 0, sources: [], zone: null, manual: false, ignored: null };
  it("\"No cover\" is named with its source, not shown as \"Clear\"", () => {
    expect(coverPreviewText({ ...base, sources: ["manual"], manual: true }, t))
      .toEqual({ css: "clear", main: "Apercu.Aucun", sub: 'Apercu.Par{"sources":"Apercu.Source.manual"}' });
    expect(coverPreviewText(base, t).main).toBe("Apercu.Degage");
  });
  it("an ignored condition reads like any ignored cover", () => {
    const text = coverPreviewText({ ...base, manual: true, ignored: { degree: "half", by: "Sharpshooter" } }, t);
    expect(text.css).toBe("ignored");
  });
});
