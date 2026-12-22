/** MOV-172 to MOV-175: a player uses a door only from close by (core and runtime movement/door-reach.mjs). */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { boxToSegment } from "../module/scripts/core/movement/door-reach.mjs";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(),
  route: (hook, handler, options) => routes.push({ hook, handler, options }) }));

describe("distance from a footprint to a door", () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  it("0 in contact, on the door or crossed by it", () => {
    expect(boxToSegment(box, [100, 0, 100, 100])).toBe(0);
    expect(boxToSegment(box, [100, 100, 100, 200])).toBe(0);   // by a corner
    expect(boxToSegment(box, [50, -50, 50, 150])).toBe(0);
    expect(boxToSegment(box, [40, 40, 60, 60])).toBe(0);       // a small door under a large creature
  });
  it("from the edge of the creature, straight, by a corner, against a slanted door", () => {
    expect(boxToSegment(box, [200, 0, 200, 100])).toBe(100);
    expect(boxToSegment(box, [130, 140, 130, 240])).toBe(50);
    expect(boxToSegment(box, [100, 200, 200, 100])).toBeCloseTo(Math.SQRT1_2 * 100);
  });
});

describe("a player and a door", () => {
  const player = { id: "p", isGM: false }, gm = { id: "g", isGM: true };
  let mod, setTheaterState, on, warned, scene;
  const token = (cell, { owner=player.id, level="ground", width=1, elevation=0 }={}) => {
    const t = { parent: scene, actor: { testUserPermission: u => u.id === owner },
      _source: { x: cell * 100, y: 0, width, height: width, level, elevation } };
    scene.tokens.push(t);
    return t;
  };
  /** A door on the left side of the square `cell`, one square long. */
  const doorAt = (cell, { levels=[], ds=0 }={}) => ({ parent: scene, c: [cell * 100, 0, cell * 100, 100], ds, isDoor: true, levels: new Set(levels) });
  const write = (wall, changes={ ds: 1 }) => routes.find(r => r.hook === "preUpdateWall").handler(wall, changes, {}, game.user.id);

  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { settings: { get: () => on, register() {} }, user: player, users: {}, modules: { get: () => null },
      i18n: { localize: k => k, format: k => k, lang: "en" } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONST = { ...globalThis.CONST, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
    globalThis.fromUuidSync = () => null;
    globalThis.CONFIG = { DND5E: { movementUnits: { ft: { conversion: 1 }, m: { conversion: 10 / 3 } } }, specialStatusEffects: {}, queries: {},
      Token: { movement: { actions: {} } },
      Canvas: { doorControlClass: class { constructor(wall) { this.wall = wall; } _onMouseDown() { this.tested = true; return false; } } } };
    globalThis.canvas = { tokens: {} };
    globalThis.ui = { notifications: { warn: text => warned.push(text) } };
    mod = await import("../module/scripts/runtime/movement/door-reach.mjs");
    ({ setTheaterState } = await import("../module/scripts/runtime/table/theater-state.mjs"));
    mod.registerDoorReach();
  }, 60000);
  beforeEach(() => {
    on = true; warned = []; game.user = player;
    scene = { grid: { size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft" }, tokens: [] };
  });

  it("the write can be cancelled", () => expect(routes.find(r => r.hook === "preUpdateWall").options.cancellable).toBe(true));

  it("in contact or one square away: the door moves, without a word", () => {
    token(0);
    expect(write(doorAt(1))).toBeUndefined();
    expect(write(doorAt(2))).toBeUndefined();
    expect(write(doorAt(2, { ds: 1 }), { ds: 0 })).toBeUndefined();
    expect(warned).toEqual([]);
  });

  it("opposite: two squares away, opening, closing and locking are refused, with one sentence each", () => {
    token(0);
    expect(write(doorAt(3))).toBe(false);
    expect(write(doorAt(3, { ds: 1 }), { ds: 0 })).toBe(false);
    expect(write(doorAt(3), { ds: 2 })).toBe(false);
    expect(write(doorAt(3, { ds: 2 }), { ds: 0 })).toBe(false);
    expect(warned).toEqual(["TropLoin", "TropLoinFermer", "TropLoinSerrure", "TropLoinSerrure"].map(k => `DND5ECOMBAT.Porte.${k}`));
  });

  describe("a click on a locked door", () => {
    const click = (wall, event={}) => {
      const control = new CONFIG.Canvas.doorControlClass({ document: wall });
      control._onMouseDown({ button: 0, stopPropagation() {}, ...event });
      return control.tested === true;   // the core's own click ran: it plays the handle sound
    };
    beforeEach(() => { player.can = gm.can = () => true; game.paused = false; });

    it("from afar: the core is not asked, no sound, the very sentence of a closed door", () => {
      token(0);
      expect(click(doorAt(3, { ds: 2 }))).toBe(false);
      write(doorAt(3));
      expect(warned).toEqual(["DND5ECOMBAT.Porte.TropLoin", "DND5ECOMBAT.Porte.TropLoin"]);
    });

    it("opposite: from close by, for a GM, with the setting off: the core tests the lock as always", () => {
      token(0);
      expect(click(doorAt(2, { ds: 2 }))).toBe(true);
      on = false;
      expect(click(doorAt(9, { ds: 2 }))).toBe(true);
      on = true;
      game.user = gm;
      expect(click(doorAt(9, { ds: 2 }))).toBe(true);
      expect(warned).toEqual([]);
    });

    it("what the core refuses by itself is left to it: another door state, another button, the pause, no right on doors", () => {
      expect(click(doorAt(9))).toBe(true);
      expect(click(doorAt(9, { ds: 2 }), { button: 2 })).toBe(true);
      game.paused = true;
      expect(click(doorAt(9, { ds: 2 }))).toBe(true);
      game.paused = false;
      player.can = () => false;
      expect(click(doorAt(9, { ds: 2 }))).toBe(true);
      expect(warned).toEqual([]);
    });
  });

  it("any one of the player's tokens is enough; somebody else's is not, nor no token at all", () => {
    expect(write(doorAt(3))).toBe(false);
    token(2, { owner: "other" });
    expect(write(doorAt(3))).toBe(false);
    token(9); token(3);
    expect(write(doorAt(3))).toBeUndefined();
  });

  it("asked for one token (picking, a key), another of the player's does not help", () => {
    const far = token(0);
    token(3);
    expect(mod.mayUseDoor(player, doorAt(3), far)).toBe(false);
    expect(mod.mayUseDoor(player, doorAt(3))).toBe(true);
  });

  it("a door of other levels is out of reach; a door of every level, or of the token's, is not", () => {
    token(0);
    expect(write(doorAt(1, { levels: ["upstairs"] }))).toBe(false);
    expect(write(doorAt(1, { levels: ["upstairs", "ground"] }))).toBeUndefined();
  });

  it("a scene in metres: 1.5 m a square, the same squares; a scene without a grid is measured the same way", () => {
    Object.assign(scene.grid, { distance: 1.5, units: "m" });
    token(0);
    expect(write(doorAt(2))).toBeUndefined();
    expect(write(doorAt(3))).toBe(false);
    Object.assign(scene.grid, { isGridless: true });
    expect(write(doorAt(2))).toBeUndefined();
    expect(write(doorAt(3))).toBe(false);
  });

  it("never the GM, nor with the setting off, nor in Theatre of the mind", () => {
    game.user = gm;
    expect(write(doorAt(9))).toBeUndefined();
    game.user = player;
    on = false;
    expect(write(doorAt(9))).toBeUndefined();
    on = true;
    setTheaterState(true);
    try { expect(write(doorAt(9))).toBeUndefined(); }
    finally { setTheaterState(false); }
    expect(warned).toEqual([]);
  });

  it("what does not change the door's state is not judged", () => {
    expect(write(doorAt(9), { flags: {} })).toBeUndefined();
    expect(write(doorAt(9), { ds: 0 })).toBeUndefined();
    expect(write({ ...doorAt(9), isDoor: false })).toBeUndefined();
  });

  it("the sentence is, word for word, the one Loot & Trade uses for a trapped door", () => {
    const text = lang => JSON.parse(readFileSync(new URL(`../module/lang/${lang}.json`, import.meta.url), "utf8"))["DND5ECOMBAT.Porte.TropLoin"];
    expect(text("en")).toBe("Too far to open this door.");
    expect(text("fr")).toBe("Trop loin pour ouvrir cette porte.");
  });
});
