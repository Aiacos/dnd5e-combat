import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { eyePoints, sightBlock } from "../module/scripts/core/vision/eyes.mjs";

const SQUARE = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

describe("eyePoints: the corners a creature looks from", () => {
  it("brings each corner of a square in by the inset, on both axes", () => {
    const points = eyePoints(SQUARE, { x: 50, y: 50, elevation: 5 }, 10);
    expect(points.map(p => [Math.round(p.x), Math.round(p.y), p.elevation])).toEqual([[10, 10, 5], [90, 10, 5], [90, 90, 5], [10, 90, 5]]);
  });
  it("takes any outline (six vertices of a hex), and never goes past the centre", () => {
    const hex = [0, 1, 2, 3, 4, 5].map(k => ({ x: 50 * Math.cos(k * Math.PI / 3), y: 50 * Math.sin(k * Math.PI / 3) }));
    const points = eyePoints(hex, { x: 0, y: 0 }, 10);
    expect(points).toHaveLength(6);
    expect(points.every(p => Math.hypot(p.x, p.y) < 50)).toBe(true);
    expect(eyePoints([{ x: 1, y: 0 }, { x: 0, y: 0 }], { x: 0, y: 0 }, 10)).toEqual([{ x: 0, y: 0, elevation: undefined }, { x: 0, y: 0, elevation: undefined }]);
  });
  it("ranks what stops sight: nothing or one's own darkness, darkness, mist", () => {
    expect([{}, { silence: true, ownDarkness: true }, { darkness: true }, { fog: true, darkness: true }].map(sightBlock)).toEqual([0, 0, 1, 2]);
  });
});

describe("viewBetween: the centre first, then the corners of the observer's space", () => {
  let viewBetween, blockedBetween;
  const scene = { grid: { size: 100, sizeX: 100, sizeY: 100, units: "ft" }, regions: [] };
  const token = (x, y=0, size=1, extra={}) => ({ parent: scene, _source: { x, y, width: size, height: size, elevation: 0 }, ...extra });
  let asked = 0;
  const disc = (x, y, radius) => ({ active: true, isPreview: false, object: { document: { flags: {} } },
    testPoint: p => { asked++; return Math.hypot(p.x - x, p.y - y) <= radius; } });
  const withDiscs = (...discs) => { asked = 0; globalThis.canvas = { ready: true, scene, effects: { darknessSources: discs } }; };
  const wall = blocks => { globalThis.CONFIG.Canvas = { polygonBackends: { sight: { testCollision: blocks } } }; };

  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null },
      settings: { register() {}, get: () => undefined }, i18n: { localize: k => k, format: k => k, lang: "en" } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG = { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    ({ viewBetween, blockedBetween } = await import("../module/scripts/adapter/vision/vision.mjs"));
  }, 60000);
  afterEach(() => { delete globalThis.canvas; delete globalThis.CONFIG.Canvas; });

  it("the centre inside the rim, the east corners outside: seen from those corners", () => {
    withDiscs(disc(-20, 50, 80));   // the token's centre is at 70 px, its inset east corners at about 117
    const view = viewBetween(token(0), token(600));
    expect(view.centre.darkness).toBe(true);
    expect(view.blocked.darkness).toBe(false);
    expect(view.eyes.map(p => Math.round(p.x))).toEqual([90, 90]);
  });
  it("a clear centre line: no corner is read", () => {
    withDiscs(disc(5, 5, 20));      // over the north-west corner only
    expect(viewBetween(token(0), token(600)).eyes).toEqual([]);
    const centreOnly = asked;
    withDiscs(disc(5, 5, 20));
    viewBetween(token(0), token(600));
    expect(asked).toBe(centreOnly);
    expect(asked).toBe(13);         // 600 px sampled every 50 px, both ends included
  });
  it("fully inside, or the target inside: still blocked", () => {
    withDiscs(disc(50, 50, 200));
    expect(blockedBetween(token(0), token(600)).darkness).toBe(true);
    withDiscs(disc(650, 50, 80));
    expect(blockedBetween(token(0), token(600)).darkness).toBe(true);
  });
  it("only the target's centre covered: blocked, the target's side is one point", () => {
    withDiscs(disc(650, 50, 20));
    expect(viewBetween(token(0), token(600)).eyes).toEqual([]);
  });
  it("a Large creature looks from the corners of its whole space", () => {
    withDiscs(disc(50, 100, 100));
    const view = viewBetween(token(0, 0, 2), token(800, 50));
    expect(view.centre.darkness).toBe(true);
    expect(view.eyes.map(p => [Math.round(p.x), Math.round(p.y)])).toEqual([[190, 10], [190, 190]]);
  });
  it("the outline the core gives (hexes) is used when there is one", () => {
    withDiscs(disc(-20, 50, 80));
    const pointed = token(0, 0, 1, { getGridSpacePolygon: () => [{ x: 100, y: 50 }, { x: 0, y: 50 }] });
    expect(viewBetween(pointed, token(600)).eyes).toHaveLength(1);
  });
  it("a corner beyond a wall does not count", () => {
    withDiscs(disc(-20, 50, 80));
    wall((from, to) => to.x > 80);
    const view = viewBetween(token(0), token(600));
    expect(view.eyes).toEqual([]);
    expect(view.blocked.darkness).toBe(true);
  });
});
