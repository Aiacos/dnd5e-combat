/**
 * #547 — a floor the creature is above is not its ceiling, even once its center has passed the edge (adapter/movement/altitude.mjs); a floor
 * it comes from below still is, whatever height is asked for. Then the same through the real move hook (runtime/movement/altitude.mjs).
 * Ground at -20 ft everywhere, a floor at 0 ft left of x = 1000; 100 px squares of 5 ft.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

const world = vi.hoisted(() => ({ handlers: new Map() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => world.handlers.set(hook, fn) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k, log: () => {}, notice: () => {} }));
vi.mock("../module/scripts/runtime/movement/move-gate.mjs", () => ({ forceMoveLater: () => {}, acceptedBeforeWalk: async () => [], moveOnceDecided: () => {} }));
vi.mock("../module/scripts/runtime/movement/void-step.mjs", () => ({ gmVoidStep: async () => {}, playerVoidStep: async () => {} }));
vi.mock("../module/scripts/adapter/vision/plane.mjs", () => ({ isEthereal: () => false }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", () => ({ pilotOf: () => null, isIntangible: () => false }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({ continuedFlags: () => null, walkOptions: () => ({}) }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/core/movement/units.mjs", () => ({ convertLength: v => v }));
vi.mock("../module/scripts/core/movement/climb-system.mjs", () => ({ climbSystemOn: () => true }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ committedPosition: t => t._source, positionOf: p => p,
  tokenCenter: (t, p) => ({ x: p.x + (t._source.width * 50), y: p.y + (t._source.height * 50) }) }));

let boundsUnder, preMove;
beforeAll(async () => {
  globalThis.game = { user: { isGM: true }, settings: { register: () => {}, get: () => true }, i18n: { localize: k => k } };
  globalThis.CONFIG = { Token: { movement: { defaultAction: "walk", actions: {} } } };
  globalThis.ui = { notifications: { warn: () => {} } };
  ({ boundsUnder } = await import("../module/scripts/adapter/movement/altitude.mjs"));
  (await import("../module/scripts/runtime/movement/altitude.mjs")).registerAltitude();
  preMove = world.handlers.get("preMoveToken");
});

const surface = (elevation, right) => ({ elevation, region: { polygonTree: { testPoint: p => p.x < right } } });
const scene = { grid: { distance: 5, units: "ft" }, getSurfaces: () => [surface(-20, Infinity), surface(0, 1000)] };
/** A flyer of `size` squares, its left edge at column `col`. */
const flyer = (size, col, elevation) => ({
  name: "Flyer", movementAction: "fly", parent: scene, move: vi.fn(async () => true),
  _source: { x: col * 100, y: 0, elevation, level: null, movementAction: "fly", width: size, height: size, depth: size },
  getContainmentTestPoints: p => Array.from({ length: size * size }, (_, n) => ({ x: p.x + 50 + ((n % size) * 100), y: p.y + 50 + (Math.floor(n / size) * 100) })),
  actor: { statuses: new Set(), effects: [], system: { attributes: { movement: { hover: false, speeds: { walk: 30, fly: 60 } } } } }
});
/** What the move hook makes of a path `[[col, elevation], …]`: the elevations it moves the creature to. */
async function flown(token, ...path) {
  const waypoints = path.map(([col, elevation]) => ({ x: col * 100, y: 0, elevation, level: null, action: "fly" }));
  const as = preMove(token, { origin: { ...token._source }, passed: { waypoints }, pending: { waypoints: [] } }, {});
  await new Promise(r => setTimeout(r, 0));
  return as ? path.map(([, elevation]) => elevation) : token.move.mock.calls.at(-1)?.[0].map(w => w.elevation) ?? null;
}

describe("#547: past the edge of a raised floor", () => {
  it.each([[2, 9.2], [3, 9]])("%i squares wide, its center past the edge: the floor it is above is no ceiling", (size, col) => {
    expect(boundsUnder(flyer(size, col, 5))).toEqual({ ground: -20, ceiling: Infinity });
  });
  it.each([[2, 9.2, -10], [3, 9, -15]])("%i squares wide, below that floor: it is its ceiling, head included", (size, col, ceiling) => {
    expect(boundsUnder(flyer(size, col, -20))).toEqual({ ground: -20, ceiling });
  });
  it("the height asked for does not count: coming from below, the floor is a ceiling", () => {
    const token = flyer(2, 9.2, -15);
    expect(boundsUnder(token, { ...token._source, elevation: 5 }, -15).ceiling).toBe(-10);
    expect(boundsUnder(token, { ...token._source, elevation: 5 }, 5).ceiling).toBe(Infinity);
  });
  it("feet exactly at the floor's height: above it", () => {
    expect(boundsUnder(flyer(2, 9.2, 0)).ceiling).toBe(Infinity);
  });
  it.each([[2, 7, 9.2], [2, 12, 9.2], [3, 6, 9], [3, 12, 9], [1, 9, 10]])("%i squares wide, from column %f to %f at 5 ft: it stays at 5 ft", async (size, from, to) => {
    expect(await flown(flyer(size, from, 5), [to, 5])).toEqual([5]);
  });
  it("step by step past the edge and away: 5 ft all along", async () => {
    expect(await flown(flyer(3, 6, 5), [8, 5], [9, 5], [11, 5])).toEqual([5, 5, 5]);
  });
  it("up under the edge, in place or sideways: stopped below the floor", async () => {
    expect(await flown(flyer(2, 9.2, -15), [9.2, 5])).toEqual([-10]);
    expect(await flown(flyer(2, 12, -15), [9.2, 5])).toEqual([-10]);
  });
  it("stopped below the floor at one step, it is still below it at the next", async () => {
    expect(await flown(flyer(2, 12, -15), [9.2, 5], [9.4, 5])).toEqual([-10, -10]);
  });
  it("down past the edge, then up again further: free once clear of the floor", async () => {
    expect(await flown(flyer(2, 7, 5), [12, -15], [14, 5])).toEqual([-15, 5]);
  });
});
