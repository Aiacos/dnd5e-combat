import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * MOV-176, MOV-177: a walk that reaches a door a neighbour module holds closed (`preUpdateWall` returning false) waits a moment for it,
 * goes on if it opens, and otherwise ends there: one try, no other route, no « no path ». Only the path search is replaced.
 */
const plans = [];
let next = [];
vi.mock("../module/scripts/adapter/movement/movement.mjs", async importOriginal => ({
  ...(await importOriginal()),
  planPath: (...args) => { plans.push(args); return next.shift() ?? null; }
}));
const { moveTo, approach, joinToken } = await import("../module/scripts/runtime/engine/actions.mjs");

const grid = { isGridless: false, isSquare: true, size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft",
  getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getCenterPoint: p => p,
  measurePath: ([a, b]) => ({ distance: Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 20 }) };
const scene = { grid, regions: [], levels: [], tokens: [], dimensions: { sceneX: 0, sceneY: 0, sceneWidth: 2000, sceneHeight: 2000, distancePixels: 20 } };
const tokenAt = (x, y) => ({ name: "Hero", actor: null, isOwner: true, parent: scene, width: 1, height: 1,
  _source: { x, y, width: 1, height: 1, elevation: 0, level: null } });
let door, warned, saved;
const throughDoor = () => ({ arrives: true, waypoints: [], door });

beforeEach(() => {
  vi.useFakeTimers();
  saved = { CONST: globalThis.CONST, ui: globalThis.ui, game: globalThis.game };
  globalThis.CONST = { ...saved.CONST, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
  warned = [];
  globalThis.ui = { notifications: { warn: m => warned.push(m), info: () => {} } };
  globalThis.game = { ...saved.game, user: { isGM: true }, settings: { get: () => undefined }, i18n: { localize: k => k, format: k => k } };
  plans.length = 0;
  door = { document: { ds: 0, tries: 0, async update() { this.tries++; } } };   // held closed: the write changes nothing
});
afterEach(() => { vi.useRealTimers(); Object.assign(globalThis, saved); });

const cell = { cells: [{ i: 0, j: 3 }] };
const WALKS = {
  "approach (cells)": () => approach(tokenAt(0, 0), cell),
  "approach (a target)": () => approach(tokenAt(0, 0), { target: tokenAt(300, 0) }),
  joinToken: () => joinToken(tokenAt(0, 0), tokenAt(300, 0))
};

describe("a door held closed on the way", () => {
  for ( const [name, walk] of Object.entries(WALKS) ) {
    it(`${name}: stops, with one try and no second path`, async () => {
      next = [throughDoor(), { arrives: true, waypoints: [] }];
      const done = walk();
      await vi.advanceTimersByTimeAsync(2000);
      expect(await done).toEqual({ arrived: false, reason: "stopped" });
      expect([plans.length, door.document.tries]).toEqual([1, 1]);
    });
  }

  it("moveTo: stops without a word", async () => {
    next = [throughDoor()];
    const done = moveTo(tokenAt(0, 0), { x: 350, y: 50 });
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect([plans.length, door.document.tries, warned]).toEqual([1, 1, []]);
  });

  it("opposite: the door opens a moment later, the walk goes on", async () => {
    next = [throughDoor(), { arrives: true, waypoints: [] }];
    setTimeout(() => { door.document.ds = 1; }, 1200);
    const done = joinToken(tokenAt(0, 0), tokenAt(300, 0));
    await vi.advanceTimersByTimeAsync(1100);
    expect(plans.length).toBe(1);
    await vi.advanceTimersByTimeAsync(300);
    await done;
    expect([plans.length, door.document.tries]).toEqual([2, 1]);
  });

  it("a hidden tab, its timers slowed to one a second: the wait is still short", async () => {
    next = [throughDoor()];
    const timer = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms) => timer(fn, Math.max(ms, 1000));
    try {
      let answer = null;
      joinToken(tokenAt(0, 0), tokenAt(300, 0)).then(r => { answer = r; });
      await vi.advanceTimersByTimeAsync(2100);
      expect(answer).toEqual({ arrived: false, reason: "stopped" });
    }
    finally { globalThis.setTimeout = timer; }
  });

  it("opposite: a door that opens at once is not waited for", async () => {
    door.document.update = async function({ ds }) { this.ds = ds; };
    next = [throughDoor(), { arrives: true, waypoints: [] }];
    await joinToken(tokenAt(0, 0), tokenAt(300, 0));
    expect(plans.length).toBe(2);
  });
});

describe("a locked door on the way of a player's walk (MOV-122)", () => {
  it("ends in front of it at once: the handle, « This door is locked. », no write, no second path", async () => {
    const told = [], sounds = [];
    globalThis.ui.notifications.info = m => told.push(m);
    door._playDoorSound = kind => sounds.push(kind);
    door.document.ds = 2;
    for ( const [name, walk] of Object.entries(WALKS) ) {
      told.length = sounds.length = plans.length = 0;
      next = [throughDoor(), { arrives: true, waypoints: [] }];
      expect(await walk(), name).toEqual({ arrived: false, reason: "stopped" });
      expect([plans.length, door.document.tries, told, sounds, warned], name).toEqual([1, 0, ["DND5ECOMBAT.Porte.Verrouillee"], ["test"], []]);
    }
  });

  it("a follower's own step is planned with the lock known; the player's « join » is not", async () => {
    next = [null, null];
    await joinToken(tokenAt(0, 0), tokenAt(300, 0), { follow: true });
    await joinToken(tokenAt(0, 0), tokenAt(300, 0));
    expect(plans.map(p => p[2].knowsLocks)).toEqual([true, false]);
  });
});
