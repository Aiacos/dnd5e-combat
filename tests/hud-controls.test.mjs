import { describe, it, expect } from "vitest";
import { HUD_CONTROLS, frontOrBack, hudControlsFor, offeredControls, parseHudInput } from "../module/scripts/core/table/hud-controls.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";
import { CORE_GM_ONLY } from "../module/scripts/core/support/settings-view.mjs";

describe("issue #460: the Token HUD controls of the menu (MNU-30, MNU-31)", () => {
  it("follow the Token HUD's order: left column, bars, right column", () => {
    expect(HUD_CONTROLS.map(c => c.id)).toEqual(["elevation", "levels", "sort", "lock", "config", "bars", "visibility", "statuses",
      "movement", "target", "combat"]);
  });
  it("elevation, levels, combat and statuses are ticked by default, the seven others are not", () => {
    expect(HUD_CONTROLS.filter(c => c.byDefault).map(c => c.id).sort()).toEqual(["combat", "elevation", "levels", "statuses"]);
  });
  it("levels, lock and visibility are a GM's only, as in the Token HUD (MNU-51)", () => {
    expect(HUD_CONTROLS.filter(c => c.gm).map(c => c.id).sort()).toEqual(["levels", "lock", "visibility"]);
  });
  it("steps 3a and 3b offer every control but the statuses palette (3c)", () => {
    expect(offeredControls().map(c => c.id)).toEqual(["elevation", "levels", "sort", "lock", "config", "bars", "visibility", "movement",
      "target", "combat"]);
  });
  const all = Object.fromEntries(HUD_CONTROLS.map(c => [c.id, true]));
  it("shows the ticked controls, in order, that the Token HUD would show this user", () => {
    expect(hudControlsFor({ chosen: all, isGM: true, canConfigure: true })).toEqual(["elevation", "levels", "sort", "lock", "config",
      "bars", "visibility", "movement", "target", "combat"]);
    expect(hudControlsFor({ chosen: all, isGM: false, canConfigure: false })).toEqual(["elevation", "sort", "bars", "movement", "target",
      "combat"]);
    expect(hudControlsFor({ chosen: all, isGM: true, canConfigure: true, canCombat: false })).not.toContain("combat");
    expect(hudControlsFor({ chosen: { combat: true, target: false }, isGM: true })).toEqual(["combat"]);
    expect(hudControlsFor({ chosen: {}, isGM: true })).toEqual([]);
  });
});

describe("issue #460: front or back for the menu's token only (MNU-38)", () => {
  const scene = [{ id: "a", sort: 0 }, { id: "b", sort: 5 }, { id: "c", sort: 2 }];
  it("to the front first, above every other token", () => expect(frontOrBack(scene, "a")).toBe(6));
  it("already on top: to the back, below every other token", () => expect(frontOrBack(scene, "b")).toBe(-1));
  it("a locked token, a token alone or an unknown one does not move", () => {
    expect(frontOrBack([{ id: "a", sort: 0, locked: true }, { id: "b", sort: 1 }], "a")).toBeNull();
    expect(frontOrBack([{ id: "a", sort: 0 }], "a")).toBeNull();
    expect(frontOrBack(scene, "z")).toBeNull();
  });
});

describe("issue #460: the Token HUD settings (MNU-30, MNU-32, MNU-50)", () => {
  const tab = SETTINGS_TABS.find(t => t.id === "menu");
  const group = tab.groups.find(g => g.id === "menuHud");
  it("one group: the switch, then one box per offered control, greyed while the switch is off", () => {
    expect(group.keys).toEqual(["actorMenuHud", ...offeredControls().map(c => c.setting)]);
    for ( const key of group.keys.slice(1) ) expect(group.sub[key]).toEqual({ parent: "actorMenuHud", off: [false] });
  });
  it("a GM's only until the player step", () => {
    for ( const key of group.keys ) expect(CORE_GM_ONLY).toContain(key);
  });
});

describe("what a value typed in the elevation or a bar field means, as in the Token HUD (MNU-34, MNU-38)", () => {
  it("a number sets it, = too; + and - add to the current value", () => {
    expect(parseHudInput("30", 10)).toEqual({ value: 30, isDelta: false, isBar: false });
    expect(parseHudInput("=5", 10)).toEqual({ value: 5, isDelta: false, isBar: false });
    expect(parseHudInput("+5", 10)).toEqual({ value: 15, delta: 5, isDelta: true, isBar: false });
    expect(parseHudInput("-7", 20, 30)).toEqual({ value: 13, delta: -7, isDelta: true, isBar: true });
    expect(parseHudInput(" -0 ", 20)).toMatchObject({ value: 20, isDelta: true });
  });
  it("a percentage is a share of the bar's maximum, or of the current value for elevation", () => {
    expect(parseHudInput("50%", 10, 40).value).toBe(20);
    expect(parseHudInput("-50%", 10, 40).value).toBe(-10);
    expect(parseHudInput("50%", -20).value).toBe(10);
  });
  it("an empty field or a text that is not a number changes nothing", () => {
    for ( const text of ["", "  ", "abc", "+", "5x", null] ) expect(parseHudInput(text, 10), String(text)).toBeNull();
  });
});
