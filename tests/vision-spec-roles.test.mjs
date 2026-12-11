/**
 * Vision spec (prive/specs/VISION.md), sections 7 and 10: what a player may do and what stays the GM's — a hidden player's token sees
 * the cones of the GM's creatures it sees (ui/stealth.mjs, VIS-127); hiding, a carried light and a lantern's hood are the owner's
 * (runtime/vision/hide.mjs, runtime/vision/lights.mjs), the world settings of the page are world settings (VIS-172). The cone, the
 * hidden state and the light documents are mocked; the drawing goes to a mocked PIXI layer.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k, locEsc: k => k, notice: () => {}, rolledAndShown: fn => fn(),
  say: async () => {}, viaActiveGM: async () => null }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (k, fn) => fn() }));
vi.mock("../module/scripts/runtime/turn/turn.mjs", () => ({ askAnyway: async () => false }));
vi.mock("../module/scripts/runtime/engine/relaunch.mjs", () => ({ relaunchUse: async () => null }));
vi.mock("../module/scripts/adapter/vision/cone.mjs", async orig => ({ ...await orig(), coneOf: doc => doc.cone ?? null }));
vi.mock("../module/scripts/runtime/vision/stealth.mjs", () => ({ isHidden: doc => !!doc.sneaking, setHidden: async () => ({}), OUT: [] }));
vi.mock("../module/scripts/adapter/vision/lights.mjs", async orig => ({ ...await orig(), carriedLightOf: () => ({}), carriedLightEffect: () => null,
  setCarriedLight: vi.fn(async (item, on) => ({ changed: true, lit: on, left: null })), setHood: vi.fn(async (item, down) => ({ changed: true, down })),
  hoodedDown: () => false }));

await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
const { registerStealthUI } = await import("../module/scripts/ui/stealth.mjs");
const { toggleHidden } = await import("../module/scripts/runtime/vision/hide.mjs");
const { toggleCarriedLight, toggleHood } = await import("../module/scripts/runtime/vision/lights.mjs");

let drawn;
beforeEach(() => {
  routes.clear();
  drawn = [];
  globalThis.game = { user: { isGM: false }, combats: [], keybindings: { register: () => {} },
    settings: { get: () => { throw new Error("not registered"); } } };
  globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "defeated" },
    Canvas: { polygonBackends: { sight: { create: () => ({ points: [0, 0, 10, 0, 0, 10] }) } } } };
  globalThis.PIXI = { Graphics: class {
    clear() { drawn.length = 0; return this; } lineStyle() { return this; } beginFill() { return this; } endFill() { return this; }
    drawPolygon(points) { drawn.push(points); return this; } } };
  globalThis.requestAnimationFrame = fn => fn();
  globalThis.Hooks = { callAll: () => {} };
  globalThis.ui = { notifications: { info: () => {}, warn: () => {} } };
});
afterEach(() => { for ( const k of ["game", "CONFIG", "PIXI", "requestAnimationFrame", "canvas", "ui", "Hooks"] ) delete globalThis[k]; });

/** A token on the canvas: `owner` (this client owns it), `sneaking` (hidden), `cone` (its out-of-combat cone), `visible` here. */
const placed = ({ owner=false, sneaking=false, cone=null, visible=true }={}) => ({ visible, controlled: false, center: { x: 0, y: 0 },
  document: { isOwner: owner, sneaking, cone, hidden: false, sight: {}, level: null, actor: { system: { attributes: { hp: { value: 10 } } }, statuses: new Set() } } });
const showCanvas = placeables => {
  globalThis.canvas = { ready: true, tokens: { placeables }, interface: { addChild: () => {} }, dimensions: { size: 100, distance: 5 }, scene: {} };
  registerStealthUI();
  for ( const h of routes.get("canvasReady") ) h();
};

describe("VIS-127 — a player whose token is hidden sees the cones of the GM's creatures it sees", () => {
  it("my token hidden: the cone of a GM creature I see is drawn", () => {
    showCanvas([placed({ owner: true, sneaking: true }), placed({ cone: { angle: 120, rotation: 0 } })]);
    expect(drawn).toHaveLength(1);
  });

  it("my token not hidden: no cone is drawn", () => {
    showCanvas([placed({ owner: true }), placed({ cone: { angle: 120, rotation: 0 } })]);
    expect(drawn).toEqual([]);
  });

  it("a creature I do not see, or one with no cone (all round), is not drawn", () => {
    showCanvas([placed({ owner: true, sneaking: true }), placed({ cone: { angle: 120, rotation: 0 }, visible: false }), placed({ cone: null })]);
    expect(drawn).toEqual([]);
  });

  it("someone else's hidden token does not show me the cones", () => {
    showCanvas([placed({ owner: false, sneaking: true }), placed({ cone: { angle: 120, rotation: 0 } })]);
    expect(drawn).toEqual([]);
  });
});

describe("VIS-172 — a player may hide, light and put out its carried lights and move a lantern's hood; the world settings are the GM's", () => {
  const item = isOwner => ({ name: "Lantern", actor: { name: "bearer", isOwner, getActiveTokens: () => [] } });

  it("its owner lights and puts out a carried light; someone else cannot", async () => {
    expect(await toggleCarriedLight(item(true), true)).toMatchObject({ changed: true, lit: true });
    expect(await toggleCarriedLight(item(true), false)).toMatchObject({ changed: true, lit: false });
    expect(await toggleCarriedLight(item(false), true)).toMatchObject({ changed: false });
  });

  it("its owner lowers and raises the hood; someone else cannot", async () => {
    expect(await toggleHood(item(true), true)).toMatchObject({ changed: true, down: true });
    expect(await toggleHood(item(false), true)).toEqual({ changed: false, reason: "notOwner" });
  });

  it("its owner can hide (the shortcut); someone else cannot", async () => {
    expect((await toggleHidden({ isOwner: false, actor: { effects: [] } })).reason).toBe("notOwner");
    const effects = [{ getFlag: (s, k) => ((k === "hidden") ? { dc: 15 } : undefined), id: "e" }];
    const actor = { name: "me", isOwner: true, effects, getActiveTokens: () => [], deleteEmbeddedDocuments: vi.fn(async () => {}) };
    expect(await toggleHidden({ isOwner: true, actor })).toEqual({ hidden: false });
    expect(actor.deleteEmbeddedDocuments).toHaveBeenCalled();
  });

  it("every world setting this page names is a world setting (a GM's); the light indicator is each user's", () => {
    const reference = readFileSync(join(import.meta.dirname, "..", "docs", "reference", "SETTINGS.md"), "utf8");
    const scope = key => reference.split("\n").find(l => l.startsWith(`| \`${key}\` |`))?.split("|")[3]?.trim();
    for ( const key of ["vision", "passivePerception", "twilightDarkness", "unconsciousSenses", "hearingRange", "anonymousLocated",
      "visionCones", "coneAngles", "stealthRules", "surpriseFromStealth", "factionRules", "etherealPlane"] ) expect(scope(key), key).toBe("world");
    expect(scope("lightIndicator")).toBe("client");
  });
});
