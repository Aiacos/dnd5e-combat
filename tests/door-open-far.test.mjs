/**
 * MOV-173, MOV-175: « Open » on a door where nobody walks up to it first (no square grid, runtime/engine/actions.mjs `approachDoor`).
 * From afar, a locked door and a closed one answer the same. The distance and the guard on the icon's click are the real ones.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";

vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(), route: (hook, handler) => { routes[hook] = handler; } }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ approachDoor: async () => true }));

const routes = {};
const STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
let setDoorOpen, scene, said, sounds;

/** The core's icon, its click as in Foundry 14.371; a write is refused as the core does when `preUpdateWall` returns false. */
class CoreControl {
  constructor(wall) { this.wall = wall; }
  _onMouseDown() {
    const { document } = this.wall;
    if ( document.ds === STATES.LOCKED ) { this.wall._playDoorSound("test"); return false; }
    return document.update({ ds: document.ds === STATES.CLOSED ? STATES.OPEN : STATES.CLOSED });
  }
}

/** A door `squares` away from the hero, who stands at the origin. */
function door(squares, ds) {
  const document = { documentName: "Wall", ds, isDoor: true, parent: scene, c: [(squares + 1) * 100, 0, (squares + 1) * 100, 100], levels: new Set(),
    async update(changes) { if ( routes.preUpdateWall(this, changes) !== false ) Object.assign(this, changes); } };
  const wall = { document, _playDoorSound: kind => sounds.push(kind) };
  document.object = wall;
  wall.doorControl = new CONFIG.Canvas.doorControlClass(wall);
  return wall;
}
const open = async wall => {
  said = []; sounds = [];
  await setDoorOpen(scene.tokens[0], wall, true);
  return { said, sounds, ds: wall.document.ds };
};

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  const tell = text => said.push(text);
  globalThis.game = { settings: { get: () => true, register() {} }, user: { id: "p", isGM: false, can: () => true }, users: {}, paused: false,
    modules: { get: () => null }, i18n: { localize: k => k, format: k => k, lang: "en" } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONST = { ...globalThis.CONST, WALL_DOOR_STATES: STATES };
  globalThis.CONFIG = { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {}, Token: { movement: { actions: {} } },
    Canvas: { doorControlClass: CoreControl } };
  globalThis.canvas = { tokens: {} };
  globalThis.ui = { notifications: { warn: tell, info: tell } };
  (await import("../module/scripts/runtime/movement/door-reach.mjs")).registerDoorReach();
  ({ setDoorOpen } = await import("../module/scripts/runtime/movement/doors.mjs"));
}, 60000);

beforeEach(() => {
  scene = { grid: { size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft", isGridless: true, isSquare: false } };
  scene.tokens = [{ parent: scene, actor: { testUserPermission: () => true }, _source: { x: 0, y: 0, width: 1, height: 1, level: "L1" } }];
});

describe("« Open » where nobody walks up to the door", () => {
  it("from afar: locked or closed, the same sentence once, no sound, nothing moves", async () => {
    const closed = await open(door(5, STATES.CLOSED)), locked = await open(door(5, STATES.LOCKED));
    expect(closed).toEqual({ said: ["DND5ECOMBAT.Porte.TropLoin"], sounds: [], ds: STATES.CLOSED });
    expect(locked).toEqual({ ...closed, ds: STATES.LOCKED });
  });

  it("opposite, from close by: the handle and « This door is locked. »; a closed one opens", async () => {
    expect(await open(door(1, STATES.LOCKED))).toEqual({ said: ["DND5ECOMBAT.Porte.Verrouillee"], sounds: ["test"], ds: STATES.LOCKED });
    expect(await open(door(1, STATES.CLOSED))).toEqual({ said: [], sounds: [], ds: STATES.OPEN });
  });
});
