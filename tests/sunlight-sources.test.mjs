/**
 * Core#289: a light that is sunlight counts as sunlight (`inSunlight`), not only the scene's global light. SRD 5.2: Daylight —
 * "The sunlight's area is Bright Light and sheds Dim Light for an additional 60 feet" (Bright Light only); Sunbeam — "This light is
 * sunlight"; Sun Blade — "The light is sunlight". A torch never is; walls stop it (`testPoint`); stronger darkness puts it out.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sunlit, LIGHT } from "../module/scripts/core/vision/illumination.mjs";
import { LIGHTS } from "../module/scripts/content/lights.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

describe("sunlit (pure)", () => {
  it("the day's bright global light is sunlight; its dim light is not", () => {
    expect(sunlit({ global: LIGHT.BRIGHT })).toBe(true);
    expect(sunlit({ global: LIGHT.DIM })).toBe(false);
    expect(sunlit({})).toBe(false);
  });
  it("a sunlight source covering the point; a plain light is not sunlight", () => {
    expect(sunlit({ lights: [{ priority: 0, sunlight: true }] })).toBe(true);
    expect(sunlit({ lights: [{ priority: 0, sunlight: false }] })).toBe(false);
  });
  it("darkness of a higher or equal priority puts it out; a weaker one does not", () => {
    expect(sunlit({ lights: [{ priority: 3, sunlight: true }], darkness: [{ priority: 5 }] })).toBe(false);
    expect(sunlit({ lights: [{ priority: 3, sunlight: true }], darkness: [{ priority: 3 }] })).toBe(false);
    expect(sunlit({ lights: [{ priority: 3, sunlight: true }], darkness: [{ priority: 2 }] })).toBe(true);
  });
});

describe("sunlight rules (SRD 5.2)", () => {
  it("Daylight: only its Bright Light; Sunbeam: all of its light; Sun Blade: its carried light", () => {
    expect(LIGHTS.daylight.sunlight).toBe("bright");
    expect(LIGHTS.sunbeam.sunlight).toBe(true);
    expect(CONTENT["sun-blade"].carriedLight.sunlight).toBe(true);
  });
  it("the schema: `light.sunlight` true or \"bright\", never on darkness; `carriedLight.sunlight` true", () => {
    expect(validateEntry({ light: LIGHTS.daylight }, { at: "x." })).toEqual([]);
    expect(validateEntry({ light: { on: "area", bright: 10, units: "ft", sunlight: "dim" } }, { at: "x." })).toEqual(['x.light.sunlight: true or "bright"']);
    expect(validateEntry({ light: { on: "area", darkness: true, sunlight: true } }, { at: "x." })).toEqual(["x.light.sunlight: not on darkness"]);
    expect(validateEntry({ carriedLight: { bright: 15, dim: 30, units: "ft", sunlight: "bright" } }, { at: "x." }))
      .toEqual(["x.carriedLight.sunlight: true or absent"]);
  });
  it("no other spell light is sunlight (Light, Continual Flame, Produce Flame, Fire Shield…)", () => {
    const others = Object.entries(LIGHTS).filter(([k]) => !["daylight", "sunbeam"].includes(k));
    expect(others.filter(([, r]) => r.sunlight).map(([k]) => k)).toEqual([]);
  });
});

describe("inSunlight reads the scene's sunlight sources (Core#289)", () => {
  let inSunlight;
  let before;
  const scene = { grid: { size: 100, sizeX: 100, sizeY: 100 }, dimensions: { size: 100 }, regions: { get: () => null } };
  const flags = f => ({ getFlag: (scope, key) => f[key] });
  /** An ambient light at (0, 0): bright 100 px, dim 300 px; `blocked`: a wall stands between it and points beyond x 150. */
  const ambient = (flag, { priority=0, blocked=false }={}) => ({
    active: true, isPreview: false, data: { x: 0, y: 0, bright: 100, priority, elevation: 0 },
    testPoint: p => (Math.hypot(p.x, p.y) <= 300) && !(blocked && (p.x > 0)),
    object: { document: { documentName: "AmbientLight", parent: scene, ...flags(flag) } }
  });
  const setCanvas = (lightSources, darknessSources=[]) => {
    globalThis.canvas = { ready: true, scene, dimensions: { distancePixels: 20 },
      environment: { globalLightSource: null, darknessLevel: 1 },
      effects: { lightSources, darknessSources, illumination: null } };
  };
  /** A one-square token whose centre is `d` px right of the light. */
  const token = d => {
    const x = d - 50;
    return { x, y: -50, width: 1, height: 1, elevation: 0, _source: { x, y: -50, width: 1, height: 1, elevation: 0 }, parent: scene };
  };
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null },
      settings: { register() {}, get: () => undefined }, i18n: { localize: k => k, format: k => k, lang: "en" } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.foundry.canvas ??= { sources: { GlobalLightSource: class {} } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.fromUuidSync ??= () => null;
    before = globalThis.canvas;
    await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as tests/self-facts.test.mjs
    ({ inSunlight } = await import("../module/scripts/adapter/vision/illumination.mjs"));
  });
  afterAll(() => { globalThis.canvas = before; });

  it("Daylight's area light: in its Bright Light, yes; in its Dim Light, no", () => {
    setCanvas([ambient({ sunlight: "bright" })]);
    expect(inSunlight(token(50))).toBe(true);
    expect(inSunlight(token(200))).toBe(false);
    expect(inSunlight(token(500))).toBe(false);
  });
  it("a light that is sunlight all over (flag true): its Dim Light too", () => {
    setCanvas([ambient({ sunlight: true })]);
    expect(inSunlight(token(200))).toBe(true);
  });
  it("a torch is not sunlight", () => {
    setCanvas([ambient({})]);
    expect(inSunlight(token(50))).toBe(false);
  });
  it("a wall between the light and the token stops the sunlight", () => {
    setCanvas([ambient({ sunlight: "bright" }, { blocked: true })]);
    expect(inSunlight(token(50))).toBe(false);
  });
  it("stronger magical darkness over the token puts it out", () => {
    const dark = { active: true, isPreview: false, data: { priority: 5 }, testPoint: () => true };
    setCanvas([ambient({ sunlight: "bright" }, { priority: 3 })], [dark]);
    expect(inSunlight(token(50))).toBe(false);
  });
  it("a token on another scene than the displayed one: the canvas lights are not its", () => {
    setCanvas([ambient({ sunlight: "bright" })]);
    expect(inSunlight({ ...token(50), parent: { ...scene } })).toBe(false);
  });
  it("a token shining with a light effect whose spell is sunlight (Sunbeam): the carrier and those near it", () => {
    const sunbeam = { uuid: "Item.sunbeam", type: "spell", name: "Sunbeam", system: { identifier: "sunbeam", level: 6 }, flags: {},
      getFlag: () => undefined, effects: [], actor: null };
    const before = globalThis.fromUuidSync;
    globalThis.fromUuidSync = uuid => (uuid === sunbeam.uuid ? sunbeam : null);
    const effect = { getFlag: (scope, key) => (key === "lightOf" ? sunbeam.uuid : undefined) };
    const source = { ...ambient({}), object: { document: { documentName: "Token", actor: { appliedEffects: [effect] } } } };
    setCanvas([source]);
    expect(inSunlight(token(200))).toBe(true);
    effect.getFlag = () => undefined;   // a torch's or a plain spell's light: not sunlight
    expect(inSunlight(token(50))).toBe(false);
    globalThis.fromUuidSync = before;
  });
});
