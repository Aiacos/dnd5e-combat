import { describe, it, expect } from "vitest";
import { isActorMenuToken, opensMenu, menuShiftEvent } from "../module/scripts/core/table/actor-menu.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";

describe("issue #460: which tokens have an actor's menu (MNU-01)", () => {
  it("a living player character or NPC that is not an object", () => {
    expect(isActorMenuToken({ actorType: "character" })).toBe(true);
    expect(isActorMenuToken({ actorType: "npc" })).toBe(true);
  });
  it("not a group, an encounter, a vehicle, an object, a trap or a corpse", () => {
    for ( const actorType of ["group", "encounter", "vehicle", undefined] ) expect(isActorMenuToken({ actorType })).toBe(false);
    expect(isActorMenuToken({ actorType: "npc", object: true })).toBe(false);
    expect(isActorMenuToken({ actorType: "npc", dead: true })).toBe(false);
    expect(isActorMenuToken()).toBe(false);
  });
});

describe("issue #460: which right-click opens the menu (MNU-10 to MNU-12)", () => {
  const plain = {}, shift = { shiftKey: true };
  it("setting off: a plain right-click opens it, Shift + right-click is left to the core, as before", () => {
    expect(opensMenu(plain, { actor: true, shiftOnly: false })).toBe(true);
    expect(opensMenu(shift, { actor: true, shiftOnly: false })).toBe(false);
  });
  it("setting on, on an actor: only Shift + right-click opens it", () => {
    expect(opensMenu(plain, { actor: true, shiftOnly: true })).toBe(false);
    expect(opensMenu(shift, { actor: true, shiftOnly: true })).toBe(true);
  });
  it("setting on, on a token that is not an actor: unchanged", () => {
    expect(opensMenu(plain, { actor: false, shiftOnly: true })).toBe(true);
    expect(opensMenu(shift, { actor: false, shiftOnly: true })).toBe(false);
  });
  it("Ctrl, Alt or Meta never open it", () => {
    for ( const key of ["ctrlKey", "altKey", "metaKey"] ) {
      expect(opensMenu({ [key]: true }, { actor: true })).toBe(false);
      expect(opensMenu({ [key]: true, shiftKey: true }, { actor: true, shiftOnly: true })).toBe(false);
    }
  });
});

describe("issue #460: a Shift held since the menu opened changes nothing (MNU-13)", () => {
  it("a press or a release counts, an auto-repeat does not", () => {
    expect(menuShiftEvent({ key: "Shift" })).toBe(true);
    expect(menuShiftEvent({ key: "Shift", repeat: true })).toBe(false);
    expect(menuShiftEvent({ key: "Alt" })).toBe(false);
  });
});

describe("issue #460: the Context menu tab (MNU-50)", () => {
  it("comes after Mouse and targeting and holds the menu settings, each placed once", () => {
    const ids = SETTINGS_TABS.map(t => t.id);
    expect(ids.indexOf("menu")).toBe(ids.indexOf("mouse") + 1);
    const tab = SETTINGS_TABS.find(t => t.id === "menu");
    expect(tab.keys).toEqual(["actorMenuShiftOnly", "nonLethalMenu", "effectApplierMenu", "debugMenu"]);
    const elsewhere = SETTINGS_TABS.filter(t => t.id !== "menu").flatMap(t => t.keys);
    for ( const key of tab.keys ) expect(elsewhere).not.toContain(key);
    expect(SETTINGS_TABS.find(t => t.id === "movement").keys).toContain("highJumpMenu");
  });
});
