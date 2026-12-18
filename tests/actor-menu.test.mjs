import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isActorMenuToken, opensMenu, menuShiftEvent, offensiveFlags } from "../module/scripts/core/table/actor-menu.mjs";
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
    expect(tab.keys.slice(0, 3)).toEqual(["actorMenuShiftOnly", "actorMenuOffensiveRed", "actorMenuHud"]);
    expect(tab.keys.slice(-3)).toEqual(["nonLethalMenu", "effectApplierMenu", "debugMenu"]);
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
  const css = readFileSync(new URL("../module/styles/dnd5e-combat.css", import.meta.url), "utf8");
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
