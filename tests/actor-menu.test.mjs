import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isActorMenuToken, leavesRightClick, opensTokenHud, opensMenu, menuShiftEvent, offensiveFlags, MENU_GESTURES, gestureFromFormerBox, gestureWarned, opensPlaceMenuWithoutToken, opensTokenMenuWithoutToken } from "../module/scripts/core/table/actor-menu.mjs";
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

describe("issue #460: which press opens the menu (MNU-10 to MNU-14)", () => {
  const right = { button: 2 }, shift = { button: 2, shiftKey: true }, middle = { button: 1 }, left = { button: 0 };
  it("right-click (the default): a plain right-click opens it, Shift + right-click and the middle click are left to the core", () => {
    for ( const gesture of ["right", undefined, "unknown", "hud"] ) {
      expect(opensMenu(right, { actor: true, gesture })).toBe(true);
      expect(opensMenu(shift, { actor: true, gesture })).toBe(false);
      expect(opensMenu(middle, { actor: true, gesture })).toBe(false);
    }
  });
  it("Shift + right-click, on an actor: only Shift + right-click opens it", () => {
    expect(opensMenu(right, { actor: true, gesture: "shift" })).toBe(false);
    expect(opensMenu(shift, { actor: true, gesture: "shift" })).toBe(true);
    expect(opensMenu(middle, { actor: true, gesture: "shift" })).toBe(false);
  });
  it("middle click, on an actor: only a plain middle click opens it, every right-click is left to the core", () => {
    expect(opensMenu(middle, { actor: true, gesture: "middle" })).toBe(true);
    expect(opensMenu({ ...middle, shiftKey: true }, { actor: true, gesture: "middle" })).toBe(false);
    expect(opensMenu(right, { actor: true, gesture: "middle" })).toBe(false);
    expect(opensMenu(shift, { actor: true, gesture: "middle" })).toBe(false);
  });
  it("right-click, and middle click for the Token HUD: only the plain middle click asks for the HUD, never the default (MNU-17)", () => {
    expect(MENU_GESTURES[0]).toBe("right");
    expect(opensTokenHud(middle, "hud")).toBe(true);
    for ( const key of ["shiftKey", "ctrlKey", "altKey", "metaKey"] ) expect(opensTokenHud({ ...middle, [key]: true }, "hud")).toBe(false);
    for ( const press of [right, shift, left] ) expect(opensTokenHud(press, "hud")).toBe(false);
    for ( const gesture of ["right", "shift", "middle", undefined, "unknown"] ) expect(opensTokenHud(middle, gesture)).toBe(false);
  });
  it("the plain right-click is Foundry's with Shift + right-click or the middle click only (MNU-11, MNU-14)", () => {
    expect(MENU_GESTURES.filter(leavesRightClick)).toEqual(["shift", "middle"]);
    expect(leavesRightClick(undefined)).toBe(false);
  });
  it("on a token that is not an actor: a plain right-click, whatever the gesture", () => {
    for ( const gesture of MENU_GESTURES ) {
      expect(opensMenu(right, { actor: false, gesture })).toBe(true);
      expect(opensMenu(shift, { actor: false, gesture })).toBe(false);
      expect(opensMenu(middle, { actor: false, gesture })).toBe(false);
    }
  });
  it("a left click, Ctrl, Alt or Meta never open it", () => {
    for ( const gesture of MENU_GESTURES ) expect(opensMenu(left, { actor: true, gesture })).toBe(false);
    for ( const key of ["ctrlKey", "altKey", "metaKey"] ) {
      expect(opensMenu({ ...right, [key]: true }, { actor: true })).toBe(false);
      expect(opensMenu({ ...shift, [key]: true }, { actor: true, gesture: "shift" })).toBe(false);
      expect(opensMenu({ ...middle, [key]: true }, { actor: true, gesture: "middle" })).toBe(false);
    }
  });
});

describe("issue #460: the former box and the warning (MNU-15, MNU-16)", () => {
  it("a ticked former box becomes Shift + right-click, only for a user who never chose a gesture", () => {
    expect(gestureFromFormerBox({ formerOn: true })).toBe("shift");
    expect(gestureFromFormerBox({ formerOn: true, chosen: true })).toBe(null);
    expect(gestureFromFormerBox({ formerOn: false })).toBe(null);
    expect(gestureFromFormerBox()).toBe(null);
  });
  it("only Shift + right-click is warned against", () => {
    expect(gestureWarned("shift")).toBe(true);
    for ( const gesture of ["right", "middle", "hud", undefined] ) expect(gestureWarned(gesture)).toBe(false);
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
    expect(tab.keys.slice(0, 4)).toEqual(["actorMenuGesture", "menuPortraits", "actorMenuOffensiveRed", "actorMenuHud"]);
    expect(tab.keys.slice(-5)).toEqual(["tokenHudMenu", "groupRollMenu", "nonLethalMenu", "effectApplierMenu", "debugMenu"]);
    const elsewhere = SETTINGS_TABS.filter(t => t.id !== "menu").flatMap(t => t.keys);
    for ( const key of tab.keys ) expect(elsewhere).not.toContain(key);
    expect(SETTINGS_TABS.find(t => t.id === "movement").keys).toContain("highJumpMenu");
  });
});

describe("issue #460: which entries are offensive (MNU-20)", () => {
  const observe = { icon: "fa-eye", label: "Observe" };
  const sword = { icon: "fa-sword", label: "Attack with Longsword" };
  const help = { icon: "fa-handshake", label: "Help" };
  it("those the calm menu hides, and only those", () => {
    expect(offensiveFlags([sword, help, observe], [observe])).toEqual([true, true, false]);
  });
  it("an entry that says it is taken at its word; the hint line never is offensive", () => {
    const shove = { icon: "fa-hands", label: "Shove", offensive: true };
    const trade = { icon: "fa-scale", label: "Trade", offensive: false };
    expect(offensiveFlags([shove, trade, { hint: true, icon: "fa-keyboard", label: "Shift" }], [shove])).toEqual([true, false, false]);
  });
  it("the same icon with another text is another entry", () => {
    expect(offensiveFlags([{ icon: "fa-sword", label: "Attack with Dagger" }], [sword])).toEqual([true]);
  });
});

describe("issue #460: the red of offensive entries stays readable (MNU-22)", () => {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const channel = c => { c /= 255; return (c <= 0.03928) ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const luminance = ([r, g, b]) => (0.2126 * channel(r)) + (0.7152 * channel(g)) + (0.0722 * channel(b));
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const css = readFileSync(new URL("../module/styles/actor-menu.css", import.meta.url), "utf8");
  const red = css.match(/\.dnd5e-combat-menu \{ --das-offensive: (#[0-9a-f]{6}); \}/)?.[1];
  it("is declared on the menu", () => expect(red).toMatch(/^#[0-9a-f]{6}$/));
  // The menu on the map is always dark: dnd5e dark (its blue-gray card, 80 % with black), the BG3 leather, the fallback.
  const backgrounds = { dnd5eDark: [30, 32, 38], bg3: [28, 18, 11], fallback: [20, 18, 16] };
  for ( const [name, background] of Object.entries(backgrounds) ) {
    it(`keeps a contrast of 4.5:1 or more on the ${name} background`, () => {
      expect(contrast(hex(red), background)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("issue #470: the GM's menu of a cell or a door with no token in hand (MNU-60, MNU-63, MNU-65)", () => {
  const gm = { isGM: true, hasToken: false, selecting: true, button: 2 };
  it("opens for a GM with no token in hand, select tool, plain right-click", () => expect(opensPlaceMenuWithoutToken(gm)).toBe(true));
  it("not for a player", () => expect(opensPlaceMenuWithoutToken({ ...gm, isGM: false })).toBe(false));
  it("not with a token in hand (its own menu applies)", () => expect(opensPlaceMenuWithoutToken({ ...gm, hasToken: true })).toBe(false));
  it("not with another tool or layer", () => expect(opensPlaceMenuWithoutToken({ ...gm, selecting: false })).toBe(false));
  it("not on another button", () => {
    expect(opensPlaceMenuWithoutToken({ ...gm, button: 0 })).toBe(false);
    expect(opensPlaceMenuWithoutToken({ ...gm, button: 1 })).toBe(false);
  });
  it("not with a modifier key (Ctrl and Alt stay the core's quick lock)", () => {
    for ( const key of ["shiftKey", "ctrlKey", "altKey", "metaKey"] ) expect(opensPlaceMenuWithoutToken({ ...gm, [key]: true })).toBe(false);
  });
  it("defaults to nothing", () => expect(opensPlaceMenuWithoutToken()).toBe(false));
});

describe("issue #470: the GM's menu of a token with no token selected (MNU-66, MNU-68, MNU-70)", () => {
  const gm = { isGM: true, selected: 0, selecting: true, actor: true, gesture: "right" };
  const plain = { button: 2 }, shift = { button: 2, shiftKey: true };
  it("follows the GM's gesture on an actor's token", () => {
    expect(opensTokenMenuWithoutToken(gm, plain)).toBe(true);
    expect(opensTokenMenuWithoutToken(gm, shift)).toBe(false);
    expect(opensTokenMenuWithoutToken({ ...gm, gesture: "shift" }, plain)).toBe(false);
    expect(opensTokenMenuWithoutToken({ ...gm, gesture: "shift" }, shift)).toBe(true);
  });
  it("middle click chosen: no right-click opens it, and the middle click keeps its own path", () => {
    for ( const keys of [plain, shift, { button: 1 }] ) expect(opensTokenMenuWithoutToken({ ...gm, gesture: "middle" }, keys)).toBe(false);
  });
  it("a plain right-click on any other token, whatever the gesture", () => {
    for ( const gesture of MENU_GESTURES ) {
      expect(opensTokenMenuWithoutToken({ ...gm, actor: false, gesture }, plain)).toBe(true);
      expect(opensTokenMenuWithoutToken({ ...gm, actor: false, gesture }, shift)).toBe(false);
    }
  });
  it("not for a player, with one or several tokens selected, while a region is placed, with another tool, with Ctrl, Alt or Meta", () => {
    expect(opensTokenMenuWithoutToken({ ...gm, isGM: false }, plain)).toBe(false);
    expect(opensTokenMenuWithoutToken({ ...gm, placement: true }, plain)).toBe(false);
    for ( const selected of [1, 2, 5] ) expect(opensTokenMenuWithoutToken({ ...gm, selected }, plain)).toBe(false);
    expect(opensTokenMenuWithoutToken({ ...gm, selecting: false }, plain)).toBe(false);
    for ( const key of ["ctrlKey", "altKey", "metaKey"] ) expect(opensTokenMenuWithoutToken(gm, { ...plain, [key]: true })).toBe(false);
    expect(opensTokenMenuWithoutToken()).toBe(false);
  });
});
