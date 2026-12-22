/**
 * Proofs of the Movement spec page (prive/specs/MOVEMENT.md) for the geometry the engine reads from the scene: distances in
 * three dimensions (MOV-44), the level that follows the elevation (MOV-28), the doors a path may open (MOV-122) and forced
 * movement on a hexagonal grid (MOV-105), and when an engine walk shows the coloured ruler (MOV-129). Fake scenes and grids, no canvas.
 */
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync } from "node:fs";

let distanceBetween, levelAt, passableDoor, pushAway;
const warnings = [];

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined } };
  globalThis.game.i18n ??= { localize: k => k, format: k => k };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.CONST ??= {};
  globalThis.CONST.WALL_DOOR_STATES ??= { CLOSED: 0, OPEN: 1, LOCKED: 2 };
  globalThis.CONST.WALL_DOOR_TYPES ??= { NONE: 0, DOOR: 1, SECRET: 2 };
  globalThis.ui = { notifications: { warn: m => warnings.push(m) } };
  globalThis.canvas = null;
  ({ distanceBetween } = await import("../module/scripts/adapter/turn/turn.mjs"));
  ({ levelAt } = await import("../module/scripts/adapter/movement/altitude.mjs"));
  ({ passableDoor } = await import("../module/scripts/adapter/movement/path-world.mjs"));
  ({ pushAway } = await import("../module/scripts/adapter/movement/movement.mjs"));
});

/* -------------------------------------------- */

/** A square grid of 100 px squares, 5 ft each; the measure counts a diagonal as one square, in 3D as on the plane. */
function squareGrid() {
  const measured = [];
  return {
    measured, sizeX: 100, sizeY: 100, distance: 5, units: "ft", isSquare: true, isGridless: false,
    getCenterPoint: p => ({ x: p.x, y: p.y }),
    measurePath(points) {
      measured.push(points);
      const [a, b] = points;
      const steps = Math.max(Math.abs(b.x - a.x) / 100, Math.abs(b.y - a.y) / 100) * 5;
      return { distance: Math.max(steps, Math.abs((b.elevation ?? 0) - (a.elevation ?? 0))) };
    }
  };
}

const tokenOn = (grid, { x, y, elevation=0 }) => ({ parent: { grid }, _source: { x, y, elevation, width: 1, height: 1, depth: 1 } });

describe("MOV-44 — distances are measured in three dimensions", () => {
  it("a creature flying 30 ft above the square next to another is 25 ft away, not adjacent", () => {
    const grid = squareGrid();
    const a = tokenOn(grid, { x: 0, y: 0 });
    const b = tokenOn(grid, { x: 100, y: 0, elevation: 30 });
    expect(distanceBetween(a, b)).toEqual({ value: 25, units: "ft" });   // feet 0–5 against 30–35: a 25 ft gap
    expect(grid.measured.at(-1).at(-1).elevation).toBe(25);
  });

  it("opposite: on the same ground, or with overlapping heights, the two are 5 ft apart", () => {
    const grid = squareGrid();
    const a = tokenOn(grid, { x: 0, y: 0 });
    expect(distanceBetween(a, tokenOn(grid, { x: 100, y: 0 })).value).toBe(5);
    expect(distanceBetween(a, tokenOn(grid, { x: 100, y: 0, elevation: 3 })).value).toBe(5);   // 3–8 overlaps 0–5
  });

  it("a hypothetical position (the end of a move) is measured with its own elevation", () => {
    const grid = squareGrid();
    const a = tokenOn(grid, { x: 0, y: 0 });
    const b = tokenOn(grid, { x: 100, y: 0 });
    expect(distanceBetween(a, b, { posA: { elevation: 20 } }).value).toBe(15);
  });
});

/* -------------------------------------------- */

/** A scene with two levels: ground 0–10 ft, upper floor 10–20 ft. */
function twoLevels() {
  const levels = [{ id: "ground", elevation: { bottom: 0, top: 10 } }, { id: "upper", elevation: { bottom: 10, top: 20 } }];
  return { levels: Object.assign(levels, { size: levels.length, get: id => levels.find(l => l.id === id) }) };
}

describe("MOV-28 — the token's level follows its elevation, except while burrowing", () => {
  it("rising above the top of its level puts the token in the level above; coming down brings it back", () => {
    const scene = twoLevels();
    expect(levelAt(scene, 12, "ground")).toBe("upper");
    expect(levelAt(scene, 4, "upper")).toBe("ground");
  });

  it("opposite: inside its own level, the level stays; with no level on the scene, nothing changes", () => {
    expect(levelAt(twoLevels(), 9, "ground")).toBe("ground");
    expect(levelAt({ levels: Object.assign([], { size: 0, get: () => null }) }, 50, "ground")).toBe("ground");
  });

  it("while burrowing (a mode placed 'under'), both places that move the level keep the token's own level", () => {
    const source = readFileSync(new URL("../module/scripts/runtime/movement/altitude.mjs", import.meta.url), "utf8");
    const calls = source.split("\n").filter(line => /levelAt\(token\.parent/.test(line));
    expect(calls).toHaveLength(2);
    for ( const line of calls ) expect(line).toMatch(/placementOf\([^)]*\) === "under"\) \? /);
  });
});

/* -------------------------------------------- */

const door = data => ({ document: { isDoor: true, ds: 0, door: 1, ...data } });

describe("MOV-122 — the path may go through closed doors", () => {
  it("a closed door is passable for the GM, secret or not; for a player when it is not secret and the game runs", () => {
    game.user = { isGM: true, can: () => true };
    expect(passableDoor(door({}))).toBe(true);
    expect(passableDoor(door({ door: 2 }))).toBe(true);
    game.user = { isGM: false, can: perm => perm === "WALL_DOORS" };
    game.paused = false;
    expect(passableDoor(door({}))).toBe(true);
    // MOV-173: a player's path does not know the lock; an automatic walk does.
    expect(passableDoor(door({ ds: 2 }))).toBe(true);
    expect(passableDoor(door({ ds: 2 }), { knowsLocks: true })).toBe(false);
    expect(passableDoor(door({}), { knowsLocks: true })).toBe(true);
  });

  it("opposite: a locked door for the GM, a wall, a secret door or a paused game for a player, a player without the door right", () => {
    game.user = { isGM: true, can: () => true };
    expect(passableDoor(door({ ds: 2 }))).toBe(false);
    expect(passableDoor({ document: { isDoor: false, ds: 0 } })).toBe(false);
    game.user = { isGM: false, can: perm => perm === "WALL_DOORS" };
    expect(passableDoor(door({ door: 2 }))).toBe(false);
    expect(passableDoor(door({ ds: 2, door: 2 }))).toBe(false);
    expect(passableDoor(door({ ds: 1 }))).toBe(false);
    game.paused = true;
    expect(passableDoor(door({}))).toBe(false);
    game.paused = false;
    game.user = { isGM: false, can: () => false };
    expect(passableDoor(door({}))).toBe(false);
    game.user = { isGM: true, can: () => true };
  });
});

/* -------------------------------------------- */

describe("MOV-105 — on a hex grid, forced movement moves nothing and the GM is warned", () => {
  const hexScene = () => ({ grid: { isSquare: false, isGridless: false, distance: 5, units: "ft", sizeX: 100, sizeY: 100 } });
  const target = scene => ({ name: "Target", parent: scene, object: {}, update: vi.fn(), move: vi.fn(),
    _source: { x: 0, y: 0, elevation: 0, width: 1, height: 1 } });

  it("a 10 ft push on a hexagonal grid moves nothing, and the GM gets a warning", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    warnings.length = 0;
    game.user = { isGM: true, can: () => true };
    const scene = hexScene();
    const pushed = target(scene);
    const out = await pushAway(target(scene), pushed, { distance: 10, units: "ft" }, {});
    expect(out).toEqual({ cells: 0, wanted: 2, blocked: true });
    expect(pushed.update).not.toHaveBeenCalled();
    expect(pushed.move).not.toHaveBeenCalled();
    expect(warnings).toEqual(["DND5ECOMBAT.Poussee.Hexagones"]);
  });

  it("opposite: a player's client moves nothing either, but shows no warning (the GM's does)", async () => {
    warnings.length = 0;
    game.user = { isGM: false, can: () => true };
    const scene = hexScene();
    expect(await pushAway(target(scene), target(scene), { distance: 10, units: "ft" }, {})).toMatchObject({ cells: 0, blocked: true });
    expect(warnings).toEqual([]);
    game.user = { isGM: true, can: () => true };
  });
});

/* -------------------------------------------- */

describe("MOV-129 — the coloured ruler of an engine walk appears only in combat", () => {
  it("in a started combat, an engine walk asks the core for its ruler", async () => {
    const { walkOptions } = await import("../module/scripts/adapter/movement/movement.mjs");
    game.combat = { started: true };
    expect(walkOptions({ autoRotate: false }).showRuler).toBe(true);
  });

  it("opposite: out of combat (or a combat not started), no ruler", async () => {
    const { walkOptions } = await import("../module/scripts/adapter/movement/movement.mjs");
    game.combat = null;
    expect(walkOptions({ autoRotate: false }).showRuler).toBe(false);
    game.combat = { started: false };
    expect(walkOptions({ autoRotate: false }).showRuler).toBe(false);
    game.combat = null;
  });
});
