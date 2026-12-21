import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { createOffered, squareEntries } from "../module/scripts/core/table/menu-groups.mjs";
import { SETTINGS_TABS } from "../module/scripts/core/support/settings-layout.mjs";
import { FEATURE_LEVELS } from "../module/scripts/core/engine/levels.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", async importOriginal => ({ ...(await importOriginal()),
  route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));

const kept = Object.fromEntries(["Hooks", "foundry", "game", "canvas", "CONFIG", "CONST", "ui"].map(k => [k, globalThis[k]]));
const registered = new Map();
const values = new Map();
const fired = [];
const probes = ["trap", "create", undefined].map(group => ({ icon: "i", label: group ?? "old", run() {}, ...(group ? { group } : {}) }));
let api, groundMenuFor, doorMenuFor, menuEntriesFor;

beforeAll(async () => {
  const hooks = new Set(["groundMenu", "doorMenu", "tokenMenu"].map(n => `dnd5e-combat.${n}`));
  globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll: (hook, ...args) => {
    if ( hooks.has(hook) ) args[0].push(...probes.map(p => ({ ...p })));
    else fired.push([hook, ...args]);
  } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG = { specialStatusEffects: {} };
  globalThis.CONST = { WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
  globalThis.ui = { controls: { render: vi.fn() }, notifications: { info: vi.fn() } };
  globalThis.game = { user: { isGM: true, id: "gm" }, users: [], modules: new Map(), i18n: { localize: k => k, format: k => k, has: () => true },
    settings: { settings: new Map(), register: (id, key, data) => registered.set(key, data),
      get: (id, key) => (values.has(key) ? values.get(key) : registered.get(key)?.default),
      set: async (id, key, value) => { values.set(key, value); registered.get(key)?.onChange?.(value); } } };
  globalThis.canvas = { ready: true, scene: { id: "scene" }, tokens: { controlled: [] }, walls: new Map(), hud: {} };
  const mod = await import("../module/scripts/runtime/table/create-on-canvas.mjs");
  mod.registerCreateOnCanvas();
  api = mod.createOnCanvasApi;
  ({ groundMenuFor, doorMenuFor, menuEntriesFor } = await import("../module/scripts/ui/pointer-menu.mjs"));
});
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
beforeEach(() => {
  values.clear();
  game.user.isGM = true;
  for ( const fn of routes.get("ready") ) fn();
  fired.length = 0;
});
const buttonOf = () => {
  const controls = { tokens: { tools: { "das-theater": { order: 7 } } } };
  for ( const fn of routes.get("getSceneControlButtons") ) fn(controls);
  return controls.tokens.tools["das-create"] ?? null;
};
const ground = () => groundMenuFor({ x: 10, y: 10 }).map(e => e.label);

describe("the « Create on canvas » button (MNU-90 to MNU-95)", () => {
  it("off by default, shown by default, a state per user and a world setting for the button", () => {
    expect(createOffered({ isGM: true })).toBe(false);
    expect(api.active()).toBe(false);
    expect(registered.get("createOnCanvas")).toMatchObject({ scope: "user", config: false, default: false });
    expect(registered.get("createOnCanvasButton")).toMatchObject({ scope: "world", config: true, default: true });
    expect(buttonOf()).toMatchObject({ toggle: true, active: false, order: 8 });
  });
  it("off, a square leaves out the reserved category only; on, it is back", async () => {
    expect(ground()).toEqual(["trap", "old"]);
    await api.set(true);
    expect(ground()).toEqual(["trap", "create", "old"]);
    expect(buttonOf().active).toBe(true);
  });
  it("a square with nothing else is empty while it is off", () => {
    expect(squareEntries([{ group: "create" }], false)).toEqual([]);
    expect(squareEntries([{ group: "create" }], true)).toHaveLength(1);
  });
  it("a token's and a door's menu are never filtered (MNU-92)", () => {
    const token = { id: "t", parent: canvas.scene, actor: null, isOwner: true, getFlag: () => undefined, object: {} };
    expect(menuEntriesFor(token).map(e => e.label)).toContain("create");
    const wall = { isDoor: true, document: { parent: canvas.scene, ds: 1, door: 1, getFlag: () => undefined, flags: {} } };
    expect(doorMenuFor(wall).map(e => e.label)).toContain("create");
  });
  it("the hook fires on a change only, not when another GM's setting changes", async () => {
    await api.set(true);
    await api.set(true);
    registered.get("createOnCanvas").onChange(false);   // the core's call for another GM's setting: this GM's own value stands
    await api.set(false);
    expect(fired).toEqual([["dnd5e-combat.createOnCanvas", true], ["dnd5e-combat.createOnCanvas", false]]);
  });
  it("hidden: no button, off, not switchable; shown again, as the GM left it (MNU-94)", async () => {
    await api.set(true);
    await game.settings.set("dnd5e-combat", "createOnCanvasButton", false);
    expect(buttonOf()).toBeNull();
    expect(api.active()).toBe(false);
    expect(await api.set(false)).toBe(false);
    expect(ground()).toEqual(["trap", "old"]);
    await game.settings.set("dnd5e-combat", "createOnCanvasButton", true);
    expect(api.active()).toBe(true);
    expect(fired.map(f => f[1])).toEqual([true, false, true]);
  });
  it("a player: no button, always off, cannot switch it", async () => {
    values.set("createOnCanvas", true);
    game.user.isGM = false;
    expect(buttonOf()).toBeNull();
    expect(api.active()).toBe(false);
    expect(await api.set(true)).toBe(false);
  });
  it("the setting sits in the « Context menu » tab; the button exists at every automation level", () => {
    expect(SETTINGS_TABS.find(t => t.id === "menu").keys).toContain("createOnCanvasButton");
    expect(FEATURE_LEVELS.registerCreateOnCanvas).toBe("essentials");
  });
});
