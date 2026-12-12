/** The GM's quick-conditions drawer of the token menu (2026-12-04): what is decided without Foundry. */
import { describe, it, expect } from "vitest";
import { COVER_CONDITIONS, cleanFavourites, drawerModel, eligibleStatuses, toggleFavourite, togglePlan } from "../module/scripts/core/effects/quick-conditions.mjs";

const STATUSES = [
  { id: "coverNone", name: "No Cover", img: "none.svg" },
  { id: "coverHalf", name: "Half Cover", img: "half.svg" },
  { id: "coverThreeQuarters", name: "Three-Quarters Cover", img: "three.svg" },
  { id: "coverTotal", name: "Total Cover", img: "total.svg" },
  { id: "prone", name: "Prone", img: "prone.svg" },
  { id: "blinded", name: "Blinded", img: "blinded.svg" },
  { id: "moduleMarked", name: "Marked", img: "modules/any/marked.webp" }
];

describe("eligible statuses", () => {
  it("takes every registered status, whoever registered it, once", () => {
    const out = eligibleStatuses([...STATUSES, { id: "prone", name: "Prone again" }]);
    expect(out.map(s => s.id)).toEqual(["coverNone", "coverHalf", "coverThreeQuarters", "coverTotal", "prone", "blinded", "moduleMarked"]);
    expect(out[6]).toEqual({ id: "moduleMarked", name: "Marked", img: "modules/any/marked.webp" });
  });

  it("leaves out what the token HUD hides, and honours hud.actorTypes", () => {
    const list = [{ id: "a", name: "A" }, { id: "b", name: "B", hud: false }, { id: "c", name: "C", hud: { actorTypes: ["character"] } }, { name: "no id" }, null];
    expect(eligibleStatuses(list).map(s => s.id)).toEqual(["a", "c"]);
    expect(eligibleStatuses(list, { actorType: "npc" }).map(s => s.id)).toEqual(["a"]);
    expect(eligibleStatuses(list, { actorType: "character" }).map(s => s.id)).toEqual(["a", "c"]);
  });

  it("reads the older label / icon fields and survives a missing list", () => {
    expect(eligibleStatuses([{ id: "old", label: "Old", icon: "old.svg" }])).toEqual([{ id: "old", name: "Old", img: "old.svg" }]);
    expect(eligibleStatuses(undefined)).toEqual([]);
  });
});

describe("favourites", () => {
  it("a stored list is made safe", () => {
    expect(cleanFavourites(["prone", "prone", "", 3, null, "blinded"])).toEqual(["prone", "blinded"]);
    expect(cleanFavourites("prone")).toEqual([]);
  });

  it("toggles, adds last, removes, and never mutates the stored list", () => {
    const stored = ["prone"];
    expect(toggleFavourite(stored, "blinded")).toEqual(["prone", "blinded"]);
    expect(toggleFavourite(stored, "prone")).toEqual([]);
    expect(toggleFavourite(stored, "prone", true)).toEqual(["prone"]);
    expect(toggleFavourite(stored, "blinded", false)).toEqual(["prone"]);
    expect(toggleFavourite(stored, "")).toEqual(["prone"]);
    expect(stored).toEqual(["prone"]);
  });
});

describe("what a click changes", () => {
  it("a plain condition is set, then removed", () => {
    expect(togglePlan("prone", [])).toEqual([{ id: "prone", active: true }]);
    expect(togglePlan("prone", new Set(["prone"]))).toEqual([{ id: "prone", active: false }]);
  });

  it("a cover condition replaces the other cover conditions, removed first", () => {
    expect(togglePlan("coverTotal", ["coverHalf", "prone"], COVER_CONDITIONS))
      .toEqual([{ id: "coverHalf", active: false }, { id: "coverTotal", active: true }]);
    expect(togglePlan("coverHalf", ["coverThreeQuarters", "coverTotal"], COVER_CONDITIONS))
      .toEqual([{ id: "coverThreeQuarters", active: false }, { id: "coverTotal", active: false }, { id: "coverHalf", active: true }]);
  });

  it("a click on the active cover condition removes it and touches nothing else", () => {
    expect(togglePlan("coverHalf", ["coverHalf", "prone"], COVER_CONDITIONS)).toEqual([{ id: "coverHalf", active: false }]);
  });

  it("the group only matters for its own members", () => {
    expect(togglePlan("prone", ["coverHalf"], COVER_CONDITIONS)).toEqual([{ id: "prone", active: true }]);
  });
});

describe("the drawer's rows", () => {
  const statuses = eligibleStatuses(STATUSES);

  it("cover first, in the list's order, the active one marked", () => {
    const model = drawerModel({ statuses, favourites: [], active: ["coverThreeQuarters"] });
    expect(COVER_CONDITIONS).toEqual(["coverNone", "coverHalf", "coverThreeQuarters", "coverTotal"]);
    expect(model.cover.map(s => [s.id, s.active])).toEqual([["coverNone", false], ["coverHalf", false], ["coverThreeQuarters", true], ["coverTotal", false]]);
    expect(model.favourites).toEqual([]);
    expect(model.others.map(s => s.id)).toEqual(["prone", "blinded", "moduleMarked"]);
  });

  it("favourites in the GM's order, a module's status included; the rest stays in the picker", () => {
    const model = drawerModel({ statuses, favourites: ["moduleMarked", "prone"], active: ["prone"] });
    expect(model.favourites.map(s => [s.id, s.active, s.favourite])).toEqual([["moduleMarked", false, true], ["prone", true, true]]);
    expect(model.others.map(s => [s.id, s.favourite])).toEqual([["blinded", false]]);
    expect(model.favourites[0].img).toBe("modules/any/marked.webp");
  });

  it("a favourite the world no longer registers is not shown; a cover condition is never a favourite", () => {
    const model = drawerModel({ statuses, favourites: ["gone", "coverHalf", "blinded"], active: [] });
    expect(model.favourites.map(s => s.id)).toEqual(["blinded"]);
    expect(model.cover).toHaveLength(4);
  });

  it("the cover list is data: an unregistered cover status is left out, a registered one is taken", () => {
    const without = statuses.filter(s => s.id !== "coverNone");
    expect(drawerModel({ statuses: without, favourites: [], active: [] }).cover.map(s => s.id)).toEqual(["coverHalf", "coverThreeQuarters", "coverTotal"]);
    const model = drawerModel({ statuses, favourites: [], active: ["coverNone"] });
    expect(model.cover.map(s => [s.id, s.active])).toEqual([["coverNone", true], ["coverHalf", false], ["coverThreeQuarters", false], ["coverTotal", false]]);
    expect(model.others.map(s => s.id)).not.toContain("coverNone");
    expect(togglePlan("coverNone", ["coverTotal"], COVER_CONDITIONS)).toEqual([{ id: "coverTotal", active: false }, { id: "coverNone", active: true }]);
  });
});
