/**
 * §891 — "teleports up to 30 feet" is the creature's own displacement, whatever its size (MOV-193); "a space within 10 feet of the space you
 * left" (Blink) stays nearest square to nearest square. Fake grids measured like the core's; no canvas.
 */
import { describe, it, expect, beforeAll } from "vitest";

let displacementOf, distanceBetween, beyondTeleport;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined } };
  globalThis.game.i18n ??= { localize: k => k, format: k => k };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false },
    applications: { api: { ApplicationV2: class {}, DialogV2: class {}, HandlebarsApplicationMixin: c => c } } };
  globalThis.CONFIG ??= { DND5E: {}, specialStatusEffects: {}, queries: {} };
  ({ displacementOf, distanceBetween } = await import("../module/scripts/adapter/turn/turn.mjs"));
  ({ beyondTeleport } = await import("../module/scripts/runtime/movement/teleport.mjs"));
}, 60000);

const rise = (a, b) => Math.abs((b.elevation ?? 0) - (a.elevation ?? 0));
const cell = v => (Math.floor(v / 100) * 100) + 50;
/** 100 px squares of 5 ft, a diagonal counted as one square. */
const square = { sizeX: 100, sizeY: 100, distance: 5, units: "ft", isSquare: true, isGridless: false,
  getCenterPoint: p => ({ x: cell(p.x), y: cell(p.y) }),
  measurePath: ([a, b]) => ({ distance: Math.max(Math.abs(b.x - a.x) / 20, Math.abs(b.y - a.y) / 20, rise(a, b)) }) };
const flat = { ...square, isSquare: false, measurePath: ([a, b]) => ({ distance: Math.hypot(b.x - a.x, b.y - a.y, rise(a, b) * 20) / 20 }) };
const gridless = { ...flat, isGridless: true };

const token = (size, grid=square) => ({ parent: { grid }, _source: { x: 0, y: 0, elevation: 0, width: size, height: size, depth: size } });
const SIZES = [["Tiny", 0.5], ["Medium", 1], ["Large", 2], ["Huge", 3], ["Gargantuan", 4]];
const nearest = (t, to) => distanceBetween(t, t, { posB: to }).value;

describe("MOV-193 — « teleports up to 30 feet »: the creature's own displacement", () => {
  it.each(SIZES)("%s: 6 squares accepted, 7 refused, straight and in diagonal", (_name, size) => {
    const teleport = { token: token(size), limit: 30 };
    for ( const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [1, -1]] ) {
      expect(beyondTeleport(teleport, { x: dx * 600, y: dy * 600 }), `6 squares (${dx}, ${dy})`).toBe(false);
      expect(beyondTeleport(teleport, { x: dx * 700, y: dy * 700 }), `7 squares (${dx}, ${dy})`).toBe(true);
    }
  });

  it("opposite: the nearest squares would let a Large creature go 35 ft, a Huge one 40, a Gargantuan one 45", () => {
    const reached = size => [6, 7, 8, 9, 10].filter(n => nearest(token(size), { x: n * 100, y: 0 }) <= 30).at(-1) * 5;
    expect(SIZES.map(([, size]) => reached(size))).toEqual([30, 30, 35, 40, 45]);
  });

  it("Tiny and Medium: the same distance as before on the flat", () => {
    for ( const size of [0.5, 1] ) for ( const n of [1, 6, 7] ) expect(displacementOf(token(size), { x: n * 100, y: 0 })).toBe(nearest(token(size), { x: n * 100, y: 0 }));
  });

  it("straight up: the change of height, not the gap above its head; no height given: the token's own", () => {
    const giant = token(3);
    expect(displacementOf(giant, { x: 0, y: 0, elevation: 35 })).toBe(35);
    giant._source.elevation = 20;
    expect(displacementOf(giant, { x: 300, y: 0 })).toBe(15);
  });

  it("without a grid, or on hexagons: from centre to centre, for every size, as before", () => {
    for ( const grid of [gridless, flat] ) for ( const [, size] of SIZES ) {
      const t = token(size, grid);
      expect(displacementOf(t, { x: 600, y: 0 })).toBe(30);
      expect(displacementOf(t, { x: 600, y: 0 })).toBe(nearest(t, { x: 600, y: 0 }));
      expect(beyondTeleport({ token: t, limit: 30 }, { x: 620, y: 0 })).toBe(true);
    }
  });
});

describe("MOV-193 — « a space within 10 feet of the space you left » (Blink): nearest square to nearest square", () => {
  it("a Huge creature may come back 4 squares away, the space 10 ft from the one it left; 5 squares is too far", () => {
    const blink = { token: token(3), limit: 10, nearest: true };
    expect(beyondTeleport(blink, { x: 400, y: 0 })).toBe(false);
    expect(beyondTeleport(blink, { x: 500, y: 0 })).toBe(true);
  });
});
