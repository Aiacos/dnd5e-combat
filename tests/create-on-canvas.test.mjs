/**
 * MNU-96: the « Create on canvas » button is gone (MNU-90 to MNU-95 retired). No button, setting, hook or API, and no category of the
 * square's menu is reserved any more.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync } from "node:fs";
import * as groups from "../module/scripts/core/table/menu-groups.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";
import { FEATURE_LEVELS } from "../module/scripts/core/engine/levels.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", async importOriginal => ({ ...(await importOriginal()),
  route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));

const kept = Object.fromEntries(["Hooks", "foundry", "game", "canvas", "CONFIG", "CONST", "ui"].map(k => [k, globalThis[k]]));
const probes = ["trap", "create", undefined].map(group => ({ icon: "i", label: group ?? "old", run() {}, ...(group ? { group } : {}) }));
let groundMenuFor;

beforeAll(async () => {
  const hooks = new Set(["groundMenu", "doorMenu", "tokenMenu"].map(n => `dnd5e-combat.${n}`));
  globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll: (hook, ...args) => {
    if ( hooks.has(hook) ) args[0].push(...probes.map(p => ({ ...p })));
  } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG = { specialStatusEffects: {} };
  globalThis.CONST = { WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
  globalThis.ui = {};
  globalThis.game = { user: { isGM: true, id: "gm" }, users: [], modules: new Map(), i18n: { localize: k => k, format: k => k, has: () => true },
    settings: { settings: new Map(), register() {}, get: () => undefined } };
  globalThis.canvas = { ready: true, scene: { id: "scene" }, tokens: { controlled: [] }, walls: new Map(), hud: {} };
  ({ groundMenuFor } = await import("../module/scripts/ui/pointer-menu.mjs"));
});
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
describe("no « Create on canvas » (MNU-96)", () => {
  it("a square's menu lists a neighbour's entry whatever its category, \"create\" included", () => {
    expect(groundMenuFor({ x: 10, y: 10 }).map(e => e.label)).toEqual(["trap", "create", "old"]);
  });
  it("no module file, setting, automation level entry or reserved group is left", () => {
    expect(existsSync(new URL("../module/scripts/runtime/table/create-on-canvas.mjs", import.meta.url))).toBe(false);
    expect(SETTINGS_TABS.flatMap(t => t.keys ?? []).filter(k => /createOnCanvas/.test(k))).toEqual([]);
    expect(Object.keys(FEATURE_LEVELS)).not.toContain("registerCreateOnCanvas");
    for ( const name of ["CREATE_GROUP", "createOffered", "squareEntries"] ) expect(groups[name]).toBeUndefined();
  });
});
