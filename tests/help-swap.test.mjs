import { describe, it, expect } from "vitest";
import { validateHelpSwap, swapCandidates, swapPick, swapStillAllowed, swapAllyPlan, pickIsConsent } from "../module/scripts/core/turn/help-swap.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { mergeEntries } from "../module/scripts/core/content/merge.mjs";
import { HEROES_OF_FAERUN_F6 } from "../module/scripts/content/heroes-of-faerun-f6.mjs";

describe("helpSwap: declaration", () => {
  it("accepts a distance and a unit", () => expect(validateHelpSwap({ within: 5, units: "ft" })).toEqual([]));
  it("refuses an unknown key, a missing or non-positive distance, a missing unit, a non-object", () => {
    expect(validateHelpSwap({ within: 5, units: "ft", free: true })).toHaveLength(1);
    expect(validateHelpSwap({ units: "ft" })).toHaveLength(1);
    expect(validateHelpSwap({ within: 0, units: "ft" })).toHaveLength(1);
    expect(validateHelpSwap({ within: 5 })).toHaveLength(1);
    expect(validateHelpSwap("5 ft")).toHaveLength(1);
  });
  it("is declared on the feat and passes the entry validation", () => {
    const entry = HEROES_OF_FAERUN_F6["emerald-enclave-fledgling"];
    expect(entry.helpSwap).toEqual({ within: 5, units: "ft" });
    expect(validateEntry(entry, "emerald-enclave-fledgling: ")).toEqual([]);
    expect(validateEntry({ helpSwap: { within: -1, units: "ft" } }, "x: ").length).toBeGreaterThan(0);
  });
  it("a world override replaces the rule, never merges it", () => {
    expect(mergeEntries([{ helpSwap: { within: 5, units: "ft" } }, { helpSwap: { within: 10, units: "ft" } }]).helpSwap).toEqual({ within: 10, units: "ft" });
  });
});

describe("helpSwap: who is offered, who is greyed", () => {
  const ally = (id, extra = {}) => ({ id, ally: true, distance: 5, incapacitated: false, ...extra });
  it("an ally at 5 feet is offered, the nearest first", () => {
    expect(swapCandidates([ally("b", { distance: 5 }), ally("a", { distance: 0 })], 5)).toEqual({ offered: ["a", "b"], greyed: [] });
  });
  it("exactly at the reach is offered; beyond it, up to twice the reach, it is greyed with its reason; further, it is not listed", () => {
    expect(swapCandidates([ally("edge", { distance: 5 })], 5).offered).toEqual(["edge"]);
    expect(swapCandidates([ally("far", { distance: 10 })], 5)).toEqual({ offered: [], greyed: [{ id: "far", reasons: ["far"] }] });
    expect(swapCandidates([ally("away", { distance: 10.5 })], 5)).toEqual({ offered: [], greyed: [] });
  });
  it("an Incapacitated ally is greyed, with both reasons when it is also too far", () => {
    expect(swapCandidates([ally("stunned", { incapacitated: true })], 5).greyed).toEqual([{ id: "stunned", reasons: ["incapacitated"] }]);
    expect(swapCandidates([ally("both", { incapacitated: true, distance: 10 })], 5).greyed).toEqual([{ id: "both", reasons: ["far", "incapacitated"] }]);
  });
  it("a defeated or non-allied creature is never listed; nothing around: nothing", () => {
    expect(swapCandidates([ally("dead", { defeated: true }), ally("foe", { ally: false })], 5)).toEqual({ offered: [], greyed: [] });
    expect(swapCandidates([], 5)).toEqual({ offered: [], greyed: [] });
  });
});

describe("helpSwap: what the GM does with the pick", () => {
  const lists = { offered: ["a", "b"], greyed: [{ id: "g", reasons: ["far"] }] };
  it("an offered id is taken; a greyed id is taken with its reasons to force; \"none\" and nothing are \"no\"; an unlisted id is refused", () => {
    expect(swapPick(lists, "b")).toEqual({ swap: "b" });
    expect(swapPick(lists, "g")).toEqual({ swap: "g", forced: ["far"] });
    expect(swapPick(lists, "none")).toEqual({ skip: "none" });
    expect(swapPick(lists, undefined)).toEqual({ skip: "none" });
    expect(swapPick(lists, "z")).toEqual({ skip: "notOffered" });
  });
  it("the final check allows what was offered and exactly what was forced, nothing more", () => {
    expect(swapStillAllowed({ offered: ["a"], greyed: [] }, "a")).toBe(true);
    expect(swapStillAllowed({ offered: [], greyed: [{ id: "g", reasons: ["far"] }] }, "g", ["far"])).toBe(true);
    expect(swapStillAllowed({ offered: [], greyed: [{ id: "g", reasons: ["far"] }] }, "g", [])).toBe(false);
    // forced for the distance, but the ally has been stunned meanwhile: a new reason was not forced
    expect(swapStillAllowed({ offered: [], greyed: [{ id: "g", reasons: ["far", "incapacitated"] }] }, "g", ["far"])).toBe(false);
    expect(swapStillAllowed({ offered: [], greyed: [] }, "g", ["far"])).toBe(false);
  });
});

describe("helpSwap: who answers for the ally", () => {
  it("the player, else the GM; an absent player is never asked", () => {
    expect(swapAllyPlan({ incapacitated: false, controller: "player" })).toEqual({ ask: "player" });
    expect(swapAllyPlan({ incapacitated: false, controller: "gm" })).toEqual({ ask: "gm" });
    expect(swapAllyPlan({ incapacitated: false, controller: "absent" })).toEqual({ skip: "absent" });
  });
  it("an Incapacitated ally is not asked, unless the swap was forced: then the GM answers for it (an absent player still stops it)", () => {
    expect(swapAllyPlan({ incapacitated: true, controller: "player" })).toEqual({ skip: "incapacitated" });
    expect(swapAllyPlan({ incapacitated: true, controller: "player" }, { forced: true })).toEqual({ ask: "gm", gmForIncapacitated: true });
    expect(swapAllyPlan({ incapacitated: true, controller: "absent" }, { forced: true })).toEqual({ skip: "absent" });
  });
  it("the pick is the consent when the same person answers for both creatures, the GM for two creatures nobody plays included", () => {
    expect(pickIsConsent("u1", "u1")).toBe(true);
    expect(pickIsConsent(null, null)).toBe(true);
    expect(pickIsConsent(undefined, null)).toBe(true);
    expect(pickIsConsent("u1", "u2")).toBe(false);
    expect(pickIsConsent(null, "u2")).toBe(false);
  });
});
