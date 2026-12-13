/**
 * #423 step 2: default values that depend on the automation level (core/engine/level-defaults.mjs).
 */
import { describe, it, expect } from "vitest";
import { CORE_LEVEL_DEFAULTS, defaultAt, levelDefaultProblems } from "../module/scripts/core/engine/level-defaults.mjs";
import { LEVELS } from "../module/scripts/core/engine/levels.mjs";
import { validateWindow } from "../module/scripts/core/support/settings-layout.mjs";
import { registeredSettings } from "../tools/lib/reference.mjs";

describe("level defaults (#423 step 2)", () => {
  it("every key is a registered Core setting, and each value one of its choices or of its type", async () => {
    const settings = new Map((await registeredSettings()).filter(s => s.namespace === "dnd5e-combat").map(s => [s.key, s.data]));
    const wrong = [];
    for ( const [key, byLevel] of Object.entries(CORE_LEVEL_DEFAULTS) ) {
      const s = settings.get(key);
      if ( !s ) { wrong.push(`${key}: not registered`); continue; }
      for ( const value of Object.values(byLevel) ) {
        const choices = (s.choices && (typeof s.choices === "object")) ? Object.keys(s.choices) : null;
        if ( choices ? !choices.includes(String(value)) : (typeof value !== typeof s.default) ) wrong.push(`${key}: ${JSON.stringify(value)}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);

  it("only Cinematic differs: Essentials, Assisted and Full keep the registered defaults", () => {
    for ( const [key, byLevel] of Object.entries(CORE_LEVEL_DEFAULTS) ) {
      expect(Object.keys(byLevel), key).toEqual(["cinematic"]);
      for ( const level of ["essentials", "assisted", "full"] ) expect(defaultAt(byLevel, level, "registered"), `${key} at ${level}`).toBe("registered");
    }
  });

  it("the study's table, Legendary Resistance left on « ask »", () => {
    const at = Object.fromEntries(Object.entries(CORE_LEVEL_DEFAULTS).map(([k, v]) => [k, v.cinematic]));
    expect(at).toEqual({ npcSaveChoice: "best", savageAttackerMode: "auto", autoFall: "always", clickToMove: "always",
      clickToAttack: "combat", heroicInspiration: "failure", ammoPrompt: false });
    expect(CORE_LEVEL_DEFAULTS).not.toHaveProperty("legendaryResistance");
  });

  it("an unknown level reads Full's default", () => {
    for ( const level of ["", "bg3", undefined, null] ) expect(defaultAt({ cinematic: "x" }, level, "registered")).toBe("registered");
    expect(defaultAt({ cinematic: "x" }, "cinematic", "registered")).toBe("x");
    expect(defaultAt(undefined, "cinematic", "registered")).toBe("registered");
  });

  it("a module's table is checked like the other lists of registerWindow", () => {
    expect(levelDefaultProblems(undefined)).toEqual([]);
    expect(levelDefaultProblems({ a: { cinematic: true } })).toEqual([]);
    expect(levelDefaultProblems([])).toHaveLength(1);
    expect(levelDefaultProblems({ a: "cinematic" })).toHaveLength(1);
    expect(levelDefaultProblems({ a: { bg3: 1 } })).toEqual(["levelDefaults.a: unknown level « bg3 »"]);
    expect(LEVELS).toContain("cinematic");
    const base = { namespace: "some-module", tabs: [{ id: "t", label: "T", keys: ["a"] }] };
    expect(validateWindow({ ...base, levelDefaults: { a: { cinematic: 1 } } })).toEqual([]);
    expect(validateWindow({ ...base, levelDefaults: { a: { bg3: 1 } } }).join()).toMatch(/unknown level/);
  });
});
