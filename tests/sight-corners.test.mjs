import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { eyePoints, sightBlock, clearLines } from "../module/scripts/core/vision/eyes.mjs";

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

describe("viewBetween: the centres first, then the corners of the two spaces", () => {
  let viewBetween, blockedBetween;
  const scene = { grid: { size: 100, sizeX: 100, sizeY: 100, units: "ft" }, regions: [] };
  const token = (x, y=0, size=1, extra={}) => ({ parent: scene, _source: { x, y, width: size, height: size, elevation: 0 }, ...extra });
  let asked = 0;
  const disc = (x, y, radius) => ({ active: true, isPreview: false, object: { document: { flags: {} } },
    testPoint: p => { asked++; return Math.hypot(p.x - x, p.y - y) <= radius; } });
  const withDiscs = (...discs) => { asked = 0; globalThis.canvas = { ready: true, scene, effects: { darknessSources: discs } }; };
  /** The clear lines: where each starts and ends, null for a centre. */
  const linesOf = view => [...(view.lines ?? [])].map(({ eye, end }) => [eye, end].map(p => p && [Math.round(p.x), Math.round(p.y)]));
  const eyesOf = view => linesOf(view).filter(([, end]) => !end).map(([eye]) => eye);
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
    expect(eyesOf(view).map(([x]) => x)).toEqual([90, 90]);
  });
  it("a clear centre line: no corner is read", () => {
    withDiscs(disc(5, 5, 20));      // over the north-west corner only
    expect(viewBetween(token(0), token(600)).lines).toBe(null);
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
  it("the target's centre covered, corners outside: seen, along lines to those corners", () => {
    withDiscs(disc(670, 50, 50));   // the target's west corners, at 610 px, are outside
    const view = viewBetween(token(0), token(600));
    expect(view.centre.darkness).toBe(true);
    expect(view.blocked.darkness).toBe(false);
    expect(linesOf(view).slice(0, 2)).toEqual([[null, [610, 10]], [null, [610, 90]]]);   // from the centre first
  });
  it("two spaces on the rims of two darknesses see each other, corner to corner", () => {
    withDiscs(disc(-20, 50, 80), disc(720, 50, 80));
    for ( const [a, b] of [[token(0), token(600)], [token(600), token(0)]] ) {
      const lines = linesOf(viewBetween(a, b));
      expect(lines).toHaveLength(4);
      expect(lines.every(([eye, end]) => eye && end)).toBe(true);
    }
  });
  it("both on the rim of the same darkness, which every line crosses: blocked", () => {
    withDiscs(disc(350, 50, 290));
    expect(viewBetween(token(0), token(600)).lines).toBe(null);
  });
  it("a point of the target's space beyond a wall does not count", () => {
    withDiscs(disc(670, 50, 50));
    wall((from, to) => (from.x > 600) && (to.x < 630));
    expect(viewBetween(token(0), token(600)).lines).toBe(null);
  });
  it("the wholly covered space costs its points only, and silence stays read between the centres", () => {
    withDiscs(disc(650, 50, 200));
    const view = viewBetween(token(0), token(600));
    expect(view.lines).toBe(null);
    expect(view.blocked).toEqual(view.centre);
    expect(asked).toBeLessThan(13 + (2 * 10));
  });
  it("a Large creature looks from the corners of its whole space", () => {
    withDiscs(disc(50, 100, 100));
    const view = viewBetween(token(0, 0, 2), token(800, 50));
    expect(view.centre.darkness).toBe(true);
    expect(eyesOf(view)).toEqual([[190, 10], [190, 190]]);
  });
  it("the outline the core gives (hexes) is used when there is one", () => {
    withDiscs(disc(-20, 50, 80));
    const pointed = token(0, 0, 1, { getGridSpacePolygon: () => [{ x: 100, y: 50 }, { x: 0, y: 50 }] });
    expect(eyesOf(viewBetween(pointed, token(600)))).toHaveLength(1);
  });
  it("a corner beyond a wall does not count", () => {
    withDiscs(disc(-20, 50, 80));
    wall((from, to) => to.x > 80);
    const view = viewBetween(token(0), token(600));
    expect(view.lines).toBe(null);
    expect(view.blocked.darkness).toBe(true);
  });
});

describe("clearLines: the least blocked line, without reading the hopeless ones", () => {
  const FOG = { fog: true, darkness: false }, DARK = { fog: false, darkness: true }, CLEAR = { fog: false, darkness: false };
  const run = (blocked, eyes, ends, table) => {
    const read = (a, b) => { calls.push(a + b); return table[a + b] ?? CLEAR; }, calls = [], view = { blocked };
    return { lines: [...clearLines(view, { eyes, ends, read, usable: () => true })], view, calls };
  };
  it("no clear line: the best becomes darkness rather than fog (some senses pierce it)", () => {
    const { lines, view } = run(FOG, ["A"], ["B", "c"], { Ac: DARK, cc: DARK });
    expect(lines).toEqual([]);
    expect(view.blocked).toBe(DARK);
  });
  it("an end covered as much as the best line so far is not read", () => {
    const { calls } = run(DARK, ["A"], ["B", "c"], { cc: FOG });
    expect(calls).toEqual(["AA", "cc"]);
  });
});
