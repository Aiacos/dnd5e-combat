/**
 * #425: the Core's GM-only client settings are never shown to a player in the DAS settings window (core/support/settings-view.mjs).
 */
import { describe, it, expect } from "vitest";
import { CORE_GM_ONLY, visibleTo, classProblems } from "../module/scripts/core/support/settings-view.mjs";
import { registeredSettings } from "../tools/lib/reference.mjs";

describe("GM-only settings (#425)", () => {
  it("the three GM-only keys are registered client settings of the Core", async () => {
    const settings = new Map((await registeredSettings()).filter(s => s.namespace === "dnd5e-combat").map(s => [s.key, s.data]));
    expect(CORE_GM_ONLY).toEqual(["gmAlertBanner", "gmAlertSeconds", "automationBadges"]);
    for ( const key of CORE_GM_ONLY ) expect(settings.get(key)?.scope, key).toBe("client");
  }, 60000);

  it("a player never sees a GM-only key; a GM does; other client keys stay visible to everyone", () => {
    const player = { scope: "client", gmOnly: CORE_GM_ONLY, isGM: false, canEditWorld: false };
    const gm = { ...player, isGM: true, canEditWorld: true };
    for ( const key of CORE_GM_ONLY ) {
      expect(visibleTo(key, player), key).toBe(false);
      expect(visibleTo(key, gm), key).toBe(true);
    }
    expect(visibleTo("clickToMove", player)).toBe(true);
    expect(visibleTo("awaitingHide", player)).toBe(true);
  });

  it("world settings still need the right to change world settings; a module without a list hides nothing", () => {
    expect(visibleTo("cover", { scope: "world", isGM: false, canEditWorld: false })).toBe(false);
    expect(visibleTo("cover", { scope: "world", isGM: false, canEditWorld: true })).toBe(true);
    expect(visibleTo("x", { scope: "client", isGM: false, canEditWorld: false })).toBe(true);
  });

  it("a neighbour's gmOnly list is checked; a key may be both advanced and GM-only", () => {
    expect(classProblems({ advanced: ["a"], gmOnly: ["a"] })).toEqual([]);
    expect(classProblems({ gmOnly: "a" })).toEqual(["gmOnly: array of setting keys expected"]);
  });
});
