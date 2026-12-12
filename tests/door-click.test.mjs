import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Core#319: a door the engine opens or closes goes through the core's door click (`DoorControl#_onMouseDown`), the method Monk's Active
 * Tiles wraps to fire its door triggers. The fakes below copy the core method (client/canvas/containers/elements/door-control.mjs, 14.371)
 * and MATT 14.01's wrapper (monks-active-tiles.js, `doorControl`, `preUpdateWall`, `triggerDoor`).
 */

const STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
let saved;

beforeAll(() => {
  saved = { CONST: globalThis.CONST, game: globalThis.game, ui: globalThis.ui };
  globalThis.CONST = { WALL_DOOR_STATES: STATES };
  globalThis.game = { user: { isGM: false, can: () => true }, paused: false, keyboard: { isModifierActive: () => false } };
  globalThis.ui = { notifications: { warn() {}, info() {} } };
});
afterAll(() => Object.assign(globalThis, saved));

/** The core's DoorControl, its click copied from Foundry 14.371. */
class FakeDoorControl {
  constructor(wall) { this.wall = wall; }
  _onMouseDown(event) {
    if ( event.button !== 0 ) return;
    event.stopPropagation();
    const { ds } = this.wall.document;
    if ( !game.user.can("WALL_DOORS") ) return false;
    if ( game.paused && !game.user.isGM ) return false;
    if ( ds === STATES.LOCKED ) { this.wall._playDoorSound("test"); return false; }
    return this.wall.document.update({ ds: ds === STATES.CLOSED ? STATES.OPEN : STATES.CLOSED }, { sound: true });
  }
}

/** A wall document whose update runs `preUpdateWall` listeners first, as the core does. */
function makeDoor(ds, { drawn=true }={}) {
  const preUpdate = [];
  const document = {
    documentName: "Wall", id: "door1", ds, updates: [],
    async update(change) {
      for ( const fn of preUpdate ) fn(this, change);
      this.updates.push(change);
      Object.assign(this, change);
      return this;
    }
  };
  const wall = { document, sounds: [], _playDoorSound(s) { this.sounds.push(s); } };
  document.object = wall;
  if ( drawn ) wall.doorControl = new FakeDoorControl(wall);
  return { wall, document, preUpdate };
}

/** Monk's Active Tiles' door triggers: `preUpdateWall` notes the change, the wrapper of the click fires it. */
function installMatt(door) {
  const fired = [];
  door.preUpdate.push((doc, update) => {
    doc._wallchange = [];
    if ( update.ds !== undefined ) {
      if ( (doc.ds === STATES.OPEN) && (update.ds === STATES.CLOSED) ) doc._wallchange.push("close");
      if ( (doc.ds === STATES.CLOSED) && (update.ds === STATES.OPEN) ) doc._wallchange.push("open");
    }
  });
  const triggerDoor = wall => {
    const changes = wall._wallchange?.length ? wall._wallchange : ["checklock"];
    fired.push(...changes.filter(c => (c !== "checklock") || (wall.ds === STATES.LOCKED)));
    wall._wallchange = [];
  };
  const control = door.wall.doorControl;
  const wrapped = control._onMouseDown;
  control._onMouseDown = function(...args) {
    const result = wrapped.apply(this, args);
    if ( result instanceof Promise ) return result.then(w => { triggerDoor(w || args[0]?.target?.wall?.document); });
    triggerDoor(this.wall.document);
    return result;
  };
  return fired;
}

describe("Core#319 — doors change through the core's door click", () => {
  it("opening and closing fire Monk's Active Tiles' door triggers", async () => {
    const { setDoorState } = await import("../module/scripts/adapter/movement/door-click.mjs");
    const door = makeDoor(STATES.CLOSED);
    const fired = installMatt(door);
    expect(await setDoorState(door.wall, true)).toBe(true);
    expect(door.document.ds).toBe(STATES.OPEN);
    expect(await setDoorState(door.document, false)).toBe(true);
    expect(door.document.ds).toBe(STATES.CLOSED);
    expect(fired).toEqual(["open", "close"]);
  });

  it("a door already in the wanted state is not clicked (the core click toggles)", async () => {
    const { setDoorState } = await import("../module/scripts/adapter/movement/door-click.mjs");
    const door = makeDoor(STATES.OPEN);
    const fired = installMatt(door);
    expect(await setDoorState(door.wall, true)).toBe(true);
    expect(door.document.updates).toEqual([]);
    expect(fired).toEqual([]);
  });

  it("a locked door stays locked; a click on it plays the handle sound and fires the check-lock trigger", async () => {
    const { setDoorState, clickDoor } = await import("../module/scripts/adapter/movement/door-click.mjs");
    const door = makeDoor(STATES.LOCKED);
    const fired = installMatt(door);
    expect(await setDoorState(door.wall, true)).toBe(false);
    expect(door.document.updates).toEqual([]);
    expect(await clickDoor(door.wall)).toBe(true);
    expect(door.document.ds).toBe(STATES.LOCKED);
    expect(door.wall.sounds).toEqual(["test"]);
    expect(fired).toEqual(["checklock"]);
  });

  it("the core's refusals hold (a player while the game is paused)", async () => {
    const { setDoorState } = await import("../module/scripts/adapter/movement/door-click.mjs");
    const door = makeDoor(STATES.CLOSED);
    game.paused = true;
    try { expect(await setDoorState(door.wall, true)).toBe(false); }
    finally { game.paused = false; }
    expect(door.document.ds).toBe(STATES.CLOSED);
  });

  it("without a drawn door control, the state is written directly", async () => {
    const { setDoorState } = await import("../module/scripts/adapter/movement/door-click.mjs");
    const door = makeDoor(STATES.CLOSED, { drawn: false });
    expect(await setDoorState(door.document, true)).toBe(true);
    expect(door.document.updates).toEqual([{ ds: STATES.OPEN }]);
  });

  it("no engine code writes a door's open / closed state except adapter/movement/door-click.mjs", () => {
    const root = join(import.meta.dirname, "..", "module", "scripts");
    const files = [];
    const walk = dir => {
      for ( const name of readdirSync(dir) ) {
        const path = join(dir, name);
        if ( statSync(path).isDirectory() ) walk(path);
        else if ( name.endsWith(".mjs") ) files.push(path);
      }
    };
    walk(root);
    const bad = [];
    for ( const file of files ) {
      const rel = relative(root, file).replaceAll("\\", "/");
      if ( (rel === "adapter/movement/door-click.mjs") || /testing/.test(rel) ) continue;
      const text = readFileSync(file, "utf8");
      for ( const m of text.matchAll(/update\(\s*\{\s*ds\s*:\s*([^,}]+)/g) ) {
        // Locking and unlocking are the GM's (the core's right click, which no module hooks); opening and closing are clicks.
        if ( /LOCKED|locked \?|\bds\b$/.test(m[1].trim()) ) continue;
        bad.push(`${rel}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
