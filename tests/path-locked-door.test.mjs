/**
 * MOV-122, MOV-173: a player's path takes a locked door for a closed one — same squares, same stop in front of it, no detour that would
 * say « this one is locked ». The GM's path and an automatic walk know the lock. The real planner, on a fake square grid; the core's
 * collision test is played by segments.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";

const STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
const grid = { isSquare: true, isGridless: false, size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft",
  getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }),
  getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getCenterPoint: ({ i, j }) => ({ x: (j * 100) + 50, y: (i * 100) + 50 }) };
let planPath, door, segments, scene, token;

/** The vertical segments (`x`, from `y0` to `y1`) a straight step crosses; both ends of a segment count, as in the core. */
const crossed = (from, to) => segments.filter(({ x, y0, y1, wall }) => {
  if ( wall.ds === STATES.OPEN ) return false;
  if ( (from.x < x) === (to.x < x) ) return false;
  const y = from.y + ((to.y - from.y) * ((x - from.x) / (to.x - from.x)));
  return (y >= y0) && (y <= y1);
});

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game = { settings: { get: () => false }, user: { id: "u", isGM: false, can: () => true }, paused: false, modules: { get: () => null },
    i18n: { localize: k => k, format: k => k } };
  globalThis.CONST = { ...globalThis.CONST, WALL_DOOR_STATES: STATES, WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 } };
  globalThis.CONFIG = { ...globalThis.CONFIG, DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, statusEffects: [],
    Token: { movement: { actions: {} } }, Canvas: { polygonBackends: { move: {} } } };
  ({ planPath } = await import("../module/scripts/adapter/movement/movement.mjs"));
}, 60000);

beforeEach(() => {
  game.user.isGM = false;
  door = { isDoor: true, door: 1, ds: STATES.CLOSED };
  const solid = { isDoor: false, door: 0, ds: 0 };
  // Six rows. A wall between columns 2 and 3, a door in it on row 1, a gap on row 5: the detour.
  segments = [{ x: 300, y0: 0, y1: 100, wall: solid }, { x: 300, y0: 100, y1: 200, wall: door }, { x: 300, y0: 200, y1: 500, wall: solid }];
  scene = { grid, regions: [], tokens: [], levels: new Map(), walls: [], dimensions: {} };
  const object = { checkCollision: (to, { origin, mode }) => {
    const hits = crossed(origin, to);
    return (mode === "any") ? hits.length > 0 : hits.map(s => ({ edges: [{ object: s.wall }] }));
  } };
  token = { id: "t", parent: scene, actor: null, movementAction: "walk", movementHistory: [], object, width: 1, height: 1,
    _source: { x: 0, y: 100, width: 1, height: 1, elevation: 0, level: "L1", depth: 1 }, getContainmentTestPoints: () => [] };
  object.document = token;
  globalThis.canvas = { level: { id: "L1" }, tokens: { placeables: [object] }, scene,
    dimensions: { sceneRect: { contains: (x, y) => (x >= 0) && (x < 1000) && (y >= 0) && (y < 600) } } };
});

const behind = { cell: { i: 1, j: 4 } };
const plan = (ds, options={}) => { door.ds = ds; return planPath(token, behind, { throughDoors: true, ...options }); };
const last = p => ({ x: p.waypoints.at(-1).x, y: p.waypoints.at(-1).y });

describe("a player's path through a far door", () => {
  it("locked or closed: the very same plan, up to the door", () => {
    const closed = plan(STATES.CLOSED), locked = plan(STATES.LOCKED);
    expect(closed.door).toBe(door);
    expect(last(closed)).toEqual({ x: 200, y: 100 });
    expect(locked).toEqual(closed);
  });

  it("opposite: the GM's plan, and an automatic walk on the player's client, go round a locked door, through a closed one", () => {
    for ( const [gm, options] of [[true, {}], [false, { knowsLocks: true }]] ) {
      game.user.isGM = gm;
      expect(plan(STATES.CLOSED, options).door).toBe(door);
      const round = plan(STATES.LOCKED, options);
      expect(round.door).toBeUndefined();
      expect(last(round)).toEqual({ x: 400, y: 100 });
    }
  });

  it("opposite: a secret door, closed or locked, is a wall for a player; without `throughDoors`, so is any door", () => {
    door.door = 2;
    for ( const ds of [STATES.CLOSED, STATES.LOCKED] ) expect(last(plan(ds))).toEqual({ x: 400, y: 100 });
    door.door = 1;
    for ( const ds of [STATES.CLOSED, STATES.LOCKED] ) expect(last(plan(ds, { throughDoors: false }))).toEqual({ x: 400, y: 100 });
  });

  it("on the Ethereal Plane, a door stops nobody: straight through, no stop in front of it", () => {
    token.actor = { statuses: new Set(["ethereal"]), effects: [], items: [], system: {} };
    for ( const ds of [STATES.CLOSED, STATES.LOCKED] ) {
      const through = plan(ds);
      expect(through.door).toBeUndefined();
      expect(last(through)).toEqual({ x: 400, y: 100 });
      expect(through.waypoints.every(p => p.y === 100)).toBe(true);
    }
  });

  it("the token's level not on view: its doors are walls, closed or locked, and the path goes round without a stop", () => {
    const level = { id: "L1", elevation: { base: 0, bottom: 0, top: 20 } };
    scene.levels = new Map([["L1", level]]);
    canvas.level = { id: "L2" };
    CONFIG.Canvas.polygonBackends.move.testCollision = (from, to) => crossed(from, to).length > 0;
    for ( const ds of [STATES.CLOSED, STATES.LOCKED] ) {
      door.ds = ds;
      const round = planPath(token, { cell: { i: 1, j: 4 }, level: "L1" }, { throughDoors: true });
      expect(round.door).toBeUndefined();
      expect(last(round)).toEqual({ x: 400, y: 100 });
      expect(round.waypoints.some(p => p.y === 500)).toBe(true);
    }
  });
});
