import { describe, it, expect } from "vitest";
import { validateHelpSwap, swapCandidates, swapPick, swapAllyPlan } from "../module/scripts/core/turn/help-swap.mjs";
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

describe("helpSwap: who is offered", () => {
  const near = (id, extra = {}) => ({ id, ally: true, distance: 5, incapacitated: false, ...extra });
  it("an ally at 5 feet is offered, the nearest first", () => {
    expect(swapCandidates([near("b", { distance: 5 }), near("a", { distance: 0 })], 5)).toEqual(["a", "b"]);
  });
  it("an ally further than the reach is not offered; exactly at the reach is", () => {
    expect(swapCandidates([near("far", { distance: 10 })], 5)).toEqual([]);
    expect(swapCandidates([near("edge", { distance: 5 })], 5)).toEqual(["edge"]);
  });
  it("an Incapacitated, a defeated or a non-allied creature is not offered", () => {
    expect(swapCandidates([near("stunned", { incapacitated: true }), near("dead", { defeated: true }), near("foe", { ally: false })], 5)).toEqual([]);
  });
  it("nothing around: nothing", () => expect(swapCandidates([], 5)).toEqual([]));
});

describe("helpSwap: what the GM does with the pick", () => {
  it("an offered id is taken, \"none\" and nothing are \"no\", an id the GM did not offer is refused", () => {
    expect(swapPick(["a", "b"], "b")).toEqual({ swap: "b" });
    expect(swapPick(["a"], "none")).toEqual({ skip: "none" });
    expect(swapPick(["a"], undefined)).toEqual({ skip: "none" });
    expect(swapPick(["a"], "z")).toEqual({ skip: "notOffered" });
  });
  it("the ally's plan: the player, else the GM; an Incapacitated ally or an absent player is never asked", () => {
    expect(swapAllyPlan({ incapacitated: false, controller: "player" })).toEqual({ ask: "player" });
    expect(swapAllyPlan({ incapacitated: false, controller: "gm" })).toEqual({ ask: "gm" });
    expect(swapAllyPlan({ incapacitated: true, controller: "player" })).toEqual({ skip: "incapacitated" });
    expect(swapAllyPlan({ incapacitated: false, controller: "absent" })).toEqual({ skip: "absent" });
  });
});
