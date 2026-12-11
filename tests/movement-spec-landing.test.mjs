/**
 * Proofs of the Movement spec page (prive/specs/MOVEMENT.md) for where a carried creature lands next to the caster (MOV-113): the same
 * place relative to the caster when it is free, otherwise the nearest free space touching the caster (`dragDestination`, also used by
 * teleport passengers, runtime/movement/passengers.mjs). A fake square grid of 100 px squares; the free spaces are given by the test.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

const world = vi.hoisted(() => ({ taken: new Set() }));

vi.mock("../module/scripts/adapter/movement/path-world.mjs", () => ({
  worldFor: () => ({ ownLevel: null, canEnd: c => !world.taken.has(`${c.i},${c.j}`) })
}));

let dragDestination;

beforeAll(async () => {
  globalThis.game ??= { user: { isGM: true }, settings: { get: () => undefined } };
  globalThis.CONFIG ??= {};
  ({ dragDestination } = await import("../module/scripts/adapter/movement/movement.mjs"));
});

const grid = {
  isSquare: true, isGridless: false, sizeX: 100, sizeY: 100,
  getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }),
  getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 })
};
const token = (x, y) => ({ parent: { grid }, _source: { x, y, elevation: 0, width: 1, height: 1, level: null } });

describe("MOV-113 — a carried creature is placed next to the caster, at the nearest free space", () => {
  it("the same place relative to the caster (one square to its left) when that space is free", () => {
    world.taken = new Set();
    const caster = token(500, 500);
    expect(dragDestination(token(0, 0), caster, { x: 400, y: 500 })).toEqual({ x: 400, y: 500 });
  });

  it("opposite: that space taken, the nearest free space touching the caster, never a taken one", () => {
    world.taken = new Set(["5,4"]);
    const caster = token(500, 500);
    const at = dragDestination(token(0, 0), caster, { x: 400, y: 500 });
    const cell = { i: at.y / 100, j: at.x / 100 };
    expect(world.taken.has(`${cell.i},${cell.j}`)).toBe(false);
    expect(Math.max(Math.abs(cell.i - 5), Math.abs(cell.j - 5))).toBe(1);   // touching the caster
    expect(Math.hypot(cell.i - 5, cell.j - 4)).toBe(1);                      // and as near as can be to the wanted space
  });

  it("every space around the caster taken: nowhere (the creature stays)", () => {
    world.taken = new Set(["4,4", "4,5", "4,6", "5,4", "5,6", "6,4", "6,5", "6,6"]);
    expect(dragDestination(token(0, 0), token(500, 500), { x: 400, y: 500 })).toBeNull();
  });
});
