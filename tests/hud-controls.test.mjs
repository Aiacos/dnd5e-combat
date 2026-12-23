import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { HUD_CONTROLS, frontOrBack, hudControlsFor, offeredControls, parseHudInput, statusGesture } from "../module/scripts/core/table/hud-controls.mjs";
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
  it("steps 3a, 3b and 3c offer every control of the Token HUD", () => {
    expect(offeredControls().map(c => c.id)).toEqual(HUD_CONTROLS.map(c => c.id));
  });
  const all = Object.fromEntries(HUD_CONTROLS.map(c => [c.id, true]));
  it("shows the ticked controls, in order, that the Token HUD would show this user", () => {
    expect(hudControlsFor({ chosen: all, isGM: true, canConfigure: true })).toEqual(["elevation", "levels", "sort", "lock", "config",
      "bars", "visibility", "statuses", "movement", "target", "combat"]);
    expect(hudControlsFor({ chosen: all, isGM: false, canConfigure: false })).toEqual(["elevation", "sort", "bars", "statuses", "movement",
      "target", "combat"]);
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
  it("a mount's rider, always drawn above it, does not count: the mount on top of the others goes to the back", () => {
    const pair = [{ id: "mount", sort: 5 }, { id: "rider", sort: 6 }, { id: "c", sort: 2 }, { id: "d", sort: 0 }];
    expect(frontOrBack(pair, "mount", ["rider"])).toBe(-1);
    expect(frontOrBack([{ id: "mount", sort: -1 }, ...pair.slice(1)], "mount", ["rider"])).toBe(3);
  });
  it("opposite: counted, the rider would send the mount to the front at every click", () => {
    const pair = [{ id: "mount", sort: 5 }, { id: "rider", sort: 6 }, { id: "c", sort: 2 }];
    expect(frontOrBack(pair, "mount")).toBe(7);
  });
  it("a pair alone on its scene does not move", () => {
    expect(frontOrBack([{ id: "mount", sort: 0 }, { id: "rider", sort: 1 }], "mount", ["rider"])).toBeNull();
  });
  it("the menu's control leaves out the tokens seated with its token", () => {
    const actions = readFileSync(new URL("../module/scripts/runtime/table/hud-actions.mjs", import.meta.url), "utf8");
    const at = actions.indexOf("export function sortFrontOrBack(");
    expect(actions.slice(at, actions.indexOf("\n}\n", at))).toMatch(/frontOrBack\(.*seatMates\(doc\)/s);
  });
});

describe("issue #460: the Token HUD settings (MNU-30, MNU-32, MNU-50)", () => {
  const tab = SETTINGS_TABS.find(t => t.id === "menu");
  const group = tab.groups.find(g => g.id === "menuHud");
  it("one group: the switch, then one box per offered control, greyed while the switch is off", () => {
    expect(group.keys).toEqual(["actorMenuHud", ...offeredControls().map(c => c.setting)]);
    for ( const key of group.keys.slice(1) ) expect(group.sub[key]).toEqual({ parent: "actorMenuHud", off: [false] });
  });
  it("a player sees the switch and the boxes of their own Token HUD; scene level, lock and visibility stay a GM's (MNU-32, MNU-51)", () => {
    const gmOnly = group.keys.filter(key => CORE_GM_ONLY.includes(key));
    expect(gmOnly.sort()).toEqual(["actorMenuHudLevels", "actorMenuHudLock", "actorMenuHudVisibility"]);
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

describe("a click on a status follows dnd5e's rule for its Token HUD (MNU-37)", () => {
  it("Concentration while concentrating ends it, or asks which spell; not concentrating, it is toggled", () => {
    expect(statusGesture({ id: "concentrating", button: 0, concentrations: 1 })).toEqual({ kind: "endConcentration" });
    expect(statusGesture({ id: "concentrating", button: 2, concentrations: 2 })).toEqual({ kind: "concentrationDialog" });
    expect(statusGesture({ id: "concentrating", button: 0, sources: 1 })).toEqual({ kind: "toggle", overlay: false, levels: 1 });
  });
  it("a condition the creature has is removed, whichever button, or dnd5e asks which source", () => {
    expect(statusGesture({ id: "prone", button: 0, sources: 1 })).toEqual({ kind: "deleteCondition" });
    expect(statusGesture({ id: "prone", button: 2, sources: 1 })).toEqual({ kind: "deleteCondition" });
    expect(statusGesture({ id: "poisoned", button: 0, sources: 2 })).toEqual({ kind: "conditionDialog" });
  });
  it("a status the creature lacks is set, as overlay on a right click", () => {
    expect(statusGesture({ id: "prone", button: 0 })).toEqual({ kind: "toggle", overlay: false, levels: 1 });
    expect(statusGesture({ id: "prone", button: 2 })).toEqual({ kind: "toggle", overlay: true, levels: -1 });
  });
  it("Exhaustion goes up one level on a left click and down one on a right click, even when the creature has it", () => {
    expect(statusGesture({ id: "exhaustion", button: 0, hasLevels: true, sources: 1 })).toEqual({ kind: "toggle", overlay: false, levels: 1 });
    expect(statusGesture({ id: "exhaustion", button: 2, hasLevels: true, sources: 1 })).toEqual({ kind: "toggle", overlay: true, levels: -1 });
  });
});
