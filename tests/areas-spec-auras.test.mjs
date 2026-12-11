/**
 * Areas spec (prive/specs/AREAS.md), AOE-137: when auras are judged again. runtime/areas/auras.mjs registers one recalculation on a
 * list of hooks; this test registers it with synthetic globals and reads back which hooks it listens to and which token changes
 * start a recalculation. The recalculation itself is played on the bench (scenario `auras-spec`).
 */
import { describe, it, expect, beforeAll } from "vitest";

const listeners = new Map();
let refreshed = 0;

beforeAll(async () => {
  globalThis.Hooks = { on: (hook, fn) => { listeners.set(hook, [...(listeners.get(hook) ?? []), fn]); return 1; }, once() {}, off() {},
    call: () => true, callAll() {} };
  // The debounced recalculation is replaced by a counter: each call that would recalculate counts once.
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: () => () => { refreshed++; }, isNewerVersion: () => false } };
  globalThis.CONFIG = { queries: {}, specialStatusEffects: { DEFEATED: "dead" } };
  globalThis.game = { user: { isGM: true, id: "gm" }, users: { activeGM: { id: "gm", isSelf: true } }, modules: { get: () => null },
    settings: { register() {}, get: () => undefined }, i18n: { localize: k => k, format: k => k, lang: "en" } };
  globalThis.canvas = null;
  const { registerAuras } = await import("../module/scripts/runtime/areas/auras.mjs");
  registerAuras();
}, 60000);

/** Calls every listener of `hook` with these arguments; returns how many recalculations they asked for. */
function fire(hook, ...args) {
  const before = refreshed;
  for ( const fn of listeners.get(hook) ?? [] ) fn(...args);
  return refreshed - before;
}

describe("AOE-137 — auras are judged again on these events", () => {
  it("a token moves, appears or goes; combat starts or ends; the scene loads; sides change; items come and go", () => {
    for ( const hook of ["moveToken", "createToken", "deleteToken", "combatStart", "deleteCombat", "canvasReady",
      "dnd5e-combat.factionsChanged", "dnd5e-combat.refreshAuras", "createItem", "deleteItem"] ) {
      expect(listeners.has(hook), hook).toBe(true);
      expect(fire(hook, {}, {}), hook).toBeGreaterThan(0);
    }
  });
  it("an effect is added or removed (a condition that switches the aura off), but not the engine's own aura copies", () => {
    const effect = aura => ({ getFlag: (scope, key) => ((key === "aura") ? aura : undefined) });
    expect(fire("createActiveEffect", effect(null))).toBeGreaterThan(0);
    expect(fire("deleteActiveEffect", effect(null))).toBeGreaterThan(0);
    expect(fire("createActiveEffect", effect({ key: "x" }))).toBe(0);
  });
  it("a token is hidden or shown, its disposition, faction or stance changes; not any other change", () => {
    for ( const changes of [{ hidden: true }, { disposition: -1 }, { flags: { "dnd5e-combat": { faction: "x" } } },
      { flags: { "dnd5e-combat": { "-=faction": null } } }, { flags: { "dnd5e-combat": { stance: "x" } } }] ) {
      expect(fire("updateToken", {}, changes), JSON.stringify(changes)).toBeGreaterThan(0);
    }
    expect(fire("updateToken", {}, { name: "renamed" })).toBe(0);
  });
  it("an actor's abilities change (an aura's value read from them); not its other data", () => {
    expect(fire("updateActor", {}, { system: { abilities: { cha: { value: 18 } } } })).toBeGreaterThan(0);
    expect(fire("updateActor", {}, { system: { details: { biography: "" } } })).toBe(0);
  });
});
