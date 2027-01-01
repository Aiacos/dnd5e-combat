/**
 * #548 — while a teleportation is aimed, the distance to the hovered space is read at the cursor: "25 ft" within range,
 * "35 ft — out of range (30 ft)" beyond it, in the scene's unit, by the measure of the refusal, whatever the hit-chance setting says.
 * The real hover of ui/pointer-mouse.mjs on a fake grid, with the English texts; then the real badge of ui/hitchance.mjs.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { teleportReadout } from "../module/scripts/core/movement/movement.mjs";

const EN = JSON.parse(readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
const world = { tp: null, settings: {} };
const badge = { showBadge: vi.fn(), hideHitChance: vi.fn() };
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ actingToken: () => null, busy: false, dashing: null, picking: null, placing: null, recalling: null, targeting: null,
  setting: () => true, inCombat: () => false, pendingTargeting: () => null }));
vi.mock("../module/scripts/ui/pointer-menu.mjs", () => ({ menu: null, closeMenu() {}, openMenu() {}, openTargetMenu() {} }));
vi.mock("../module/scripts/ui/hitchance.mjs", () => ({ ...badge, showHitChance() {}, showSaveChance() {}, hitChanceShown: () => false }));
vi.mock("../module/scripts/ui/theme.mjs", () => ({ applyTheme: el => el }));
vi.mock("../module/scripts/runtime/movement/teleport.mjs", async original => ({ ...(await original()), currentTeleport: () => world.tp }));

/** What the badge is made of, without a browser. */
const node = () => ({ hidden: false, children: [], style: {}, textContent: "", offsetWidth: 80, offsetHeight: 30, names: new Set(),
  classList: { add(...c) { for ( const n of c ) this.of.names.add(n); }, remove(...c) { for ( const n of c ) this.of.names.delete(n); } },
  append(...n) { this.children.push(...n); }, replaceChildren(...n) { this.children = n; } });
const made = [];
const kept = Object.fromEntries(["window", "document", "canvas", "game", "ui", "foundry", "Hooks", "CONFIG"].map(k => [k, globalThis[k]]));
globalThis.window = { addEventListener() {}, removeEventListener() {}, innerWidth: 1920, innerHeight: 1080 };
globalThis.document = { body: { dataset: {}, append() {} }, getElementById: () => null,
  createElement: () => { const el = node(); el.classList.of = el; made.push(el); return el; } };
globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false },
  applications: { api: { ApplicationV2: class {}, DialogV2: class {}, HandlebarsApplicationMixin: c => c } } };
globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll() {} };
globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {} };
globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: (_scope, key) => world.settings[key] },
  i18n: { localize: key => EN[key], format: (key, data) => EN[key].replace(/\{(\w+)\}/g, (_all, name) => data[name]) } };
const { onPointerMove, onPointerDown, onPointerUp, onKeyDown } = await import("../module/scripts/ui/pointer-mouse.mjs");
const { teleportRange, beyondTeleport } = await vi.importActual("../module/scripts/runtime/movement/teleport.mjs");
const shown = await vi.importActual("../module/scripts/ui/hitchance.mjs");
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

/** 100 px squares, a diagonal counted as one square. */
const grid = (distance, units) => ({ sizeX: 100, sizeY: 100, distance, units, isSquare: true, isGridless: false,
  getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }),
  getCenterPoint: p => ({ x: (Math.floor(p.x / 100) * 100) + 50, y: (Math.floor(p.y / 100) * 100) + 50 }),
  measurePath: ([a, b]) => ({ distance: Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 100 * distance }) });
const token = (g, size=1) => ({ id: "caster", parent: { grid: g }, _source: { x: 0, y: 0, elevation: 0, width: size, height: size, depth: size } });
const view = {};
/** The mouse over the square `squares` to the right of the caster's, one row down. */
const hover = squares => { const event = { target: view, clientX: (squares * 100) + 40, clientY: 140, buttons: 0 }; onPointerMove(event); return event; };
const cursor = () => globalThis.document.body.dataset.dnd5eCombatCursor ?? null;

beforeEach(() => {
  for ( const spy of Object.values(badge) ) spy.mockClear();
  world.settings = { hitChance: true, hitChancePlayers: "full" };
  world.tp = { token: token(grid(5, "ft")), limit: 30 };
  delete globalThis.document.body.dataset.dnd5eCombatCursor;
  globalThis.game.user = { isGM: true };
  globalThis.ui = { notifications: { info() {} } };
  globalThis.canvas = { ready: true, app: { view }, tokens: { _movementPlanningContext: {}, _cancelMovementPlanning() {}, controlled: [], hover: null },
    canvasCoordinatesFromClient: p => ({ x: p.x, y: p.y }) };
});

describe("#548: the distance read at the cursor while a teleportation is aimed", () => {
  it("within range: the distance alone, in the scene's unit, in the plain tone", () => {
    const event = hover(5);
    expect(badge.showBadge).toHaveBeenLastCalledWith(event, "25 ft", { always: true, tone: null });
    hover(6);
    expect(badge.showBadge).toHaveBeenLastCalledWith(expect.anything(), "30 ft", { always: true, tone: null });
    expect(cursor()).toBe(null);
  });

  it("beyond it: the distance, « out of range » and the range, with the refusal's cursor", () => {
    const event = hover(7);
    expect(badge.showBadge).toHaveBeenLastCalledWith(event, "35 ft — out of range (30 ft)", { always: true, tone: "poor" });
    expect(cursor()).toBe("outOfRange");
    hover(2);
    expect(badge.showBadge).toHaveBeenLastCalledWith(expect.anything(), "10 ft", { always: true, tone: null });
    expect(cursor()).toBe(null);
  });

  it("a scene in metres reads in metres", () => {
    world.tp = { token: token(grid(1.5, "m")), limit: 9 };
    hover(3);
    expect(badge.showBadge).toHaveBeenLastCalledWith(expect.anything(), "4.5 m", { always: true, tone: null });
    hover(7);
    expect(badge.showBadge).toHaveBeenLastCalledWith(expect.anything(), "10.5 m — out of range (9 m)", { always: true, tone: "poor" });
  });

  it("the number and the verdict are those of the refusal, for a Large creature and for « within 10 feet of the space you left »", () => {
    const large = { token: token(grid(5, "ft"), 2), limit: 30 };
    expect(teleportRange(large, { x: 600, y: 0 })).toEqual({ distance: 30, far: false });
    expect(teleportRange(large, { x: 700, y: 0 })).toEqual({ distance: 35, far: true });
    const blink = { token: token(grid(5, "ft"), 3), limit: 10, nearest: true };
    expect(teleportRange(blink, { x: 400, y: 0 })).toEqual({ distance: 10, far: false });
    for ( const tp of [large, blink] ) for ( const x of [300, 400, 500, 600, 700] ) expect(teleportRange(tp, { x, y: 0 }).far).toBe(beyondTeleport(tp, { x, y: 0 }));
  });

  it("a hair beyond the range never reads as the range itself; within it, to the nearest tenth", () => {
    expect(teleportReadout({ distance: 30.04, far: true }, 30)).toEqual({ distance: 30.1, limit: 30 });
    expect(teleportReadout({ distance: 35, far: true }, 30)).toEqual({ distance: 35, limit: 30 });
    expect(teleportReadout({ distance: 35.0000001, far: true }, 30)).toEqual({ distance: 35, limit: 30 });
    expect(teleportReadout({ distance: 29.96, far: false }, 30).distance).toBe(30);
    expect(teleportReadout({ distance: 7.07, far: false }, 30).distance).toBe(7.1);
    // A range converted from another unit (5 m in a scene in feet, no grid): 16.67 ft is not "16.7 ft — out of range (16.7 ft)".
    expect(teleportReadout({ distance: 16.67, far: true }, 50 / 3)).toEqual({ distance: 16.7, limit: 16.6 });
  });

  it("opposites: a teleportation without a range reads nothing, nor does the mouse when no destination is being chosen", () => {
    for ( const limit of [null, Infinity] ) {
      world.tp = { token: token(grid(5, "ft")), limit };
      hover(5);
    }
    canvas.tokens._movementPlanningContext = null;
    world.tp = { token: token(grid(5, "ft")), limit: 30 };
    hover(5);
    world.tp = null;
    hover(5);
    expect(badge.showBadge).not.toHaveBeenCalled();
  });

  it("the number goes when the space is chosen by a click, and when Escape gives the jump up, without waiting for the mouse to move", () => {
    hover(5);
    badge.hideHitChance.mockClear();
    onPointerDown({ target: view, button: 0, buttons: 1, clientX: 540, clientY: 140 });
    expect(badge.hideHitChance).toHaveBeenCalledTimes(1);
    hover(7);
    badge.hideHitChance.mockClear();
    onKeyDown({ key: "Escape", target: view, type: "keydown" });
    expect(badge.hideHitChance).toHaveBeenCalledTimes(1);
    expect(cursor()).toBe(null);
    hover(7);
    badge.hideHitChance.mockClear();
    const rightClick = { target: view, button: 2, buttons: 2, clientX: 740, clientY: 140, preventDefault() {}, stopImmediatePropagation() {} };
    onPointerDown(rightClick);
    onPointerUp({ ...rightClick, buttons: 0 });
    expect(badge.hideHitChance).toHaveBeenCalledTimes(1);
    expect(cursor()).toBe(null);
  });

  it("at each reading the hover before is cleared: its aiming line goes, and the hover after the aim starts afresh", () => {
    hover(5);
    expect(badge.hideHitChance).toHaveBeenCalledTimes(1);
    expect(badge.hideHitChance.mock.invocationCallOrder[0]).toBeLessThan(badge.showBadge.mock.invocationCallOrder[0]);
  });
});

describe("#548: the badge of the distance does not depend on the hit-chance setting", () => {
  const badgeEl = () => made.find(el => el.names.has("dnd5e-combat-hitchance"));
  const off = { "the world setting off": [{ hitChance: false }, true], "a player who is shown nothing": [{ hitChance: true, hitChancePlayers: "off" }, false] };

  it.each(Object.entries(off))("%s: « Out of range » of an attack stays hidden, the distance of a jump shows", (_name, [settings, isGM]) => {
    world.settings = settings;
    globalThis.game.user = { isGM };
    shown.showBadge({ clientX: 10, clientY: 10 }, "Out of range");
    expect(badgeEl()?.hidden ?? true).toBe(true);
    shown.showBadge({ clientX: 10, clientY: 10 }, "25 ft", { always: true, tone: null });
    expect(badgeEl().hidden).toBe(false);
    expect(badgeEl().children.map(c => c.textContent)).toEqual(["25 ft"]);
    expect(badgeEl().names.has("poor")).toBe(false);
    shown.hideHitChance();
  });

  it("beyond the range it takes the refusal's colour; any other badge keeps it, as before", () => {
    shown.showBadge({ clientX: 10, clientY: 10 }, "35 ft — out of range (30 ft)", { always: true, tone: "poor" });
    expect(badgeEl().names.has("poor")).toBe(true);
    shown.showBadge({ clientX: 10, clientY: 10 }, "25 ft", { always: true, tone: null });
    expect(badgeEl().names.has("poor")).toBe(false);
    shown.showBadge({ clientX: 10, clientY: 10 }, "Out of range");
    expect(badgeEl().names.has("poor")).toBe(true);
    expect(badgeEl().hidden).toBe(false);
  });
});
