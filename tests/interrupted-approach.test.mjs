import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * ATK-202: the walk that was to end in an action is cut short. `walk` (adapter/movement/movement.mjs) tells apart what the player did not
 * ask for (`takeHalted`), `engage` drops the action and answers `INTERRUPTED`, `engageWith` (ui/engage-with.mjs) tells whoever ordered it.
 */
const world = vi.hoisted(() => ({ plan: null }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", async importOriginal => ({ ...(await importOriginal()), planPath: () => world.plan }));
const { walk, stopWalking, stopAllWalks, haltWalks, takeHalted } = await import("../module/scripts/adapter/movement/movement.mjs");
const { engage, INTERRUPTED } = await import("../module/scripts/runtime/engine/actions.mjs");
const { engageWith } = await import("../module/scripts/ui/engage-with.mjs");

const grid = { isGridless: false, isSquare: true, size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft",
  getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getCenterPoint: p => p,
  measurePath: ([a, b]) => ({ distance: Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 20 }) };
const scene = { grid, regions: [], levels: [], tokens: [], dimensions: { sceneX: 0, sceneY: 0, sceneWidth: 2000, sceneHeight: 2000, distancePixels: 20 } };

/** A token whose core move runs `during`, then answers `done`. */
function tokenAt(x, { during=() => {}, done=true }={}) {
  const token = { id: `t${x}`, uuid: `t${x}`, name: "Hero", actor: null, isOwner: true, parent: scene, width: 1, height: 1, movementAction: "walk", movementHistory: [],
    movement: { state: "completed", user: { isSelf: true } }, stopMovement() { this.movement = { ...this.movement, state: "stopped" }; },
    _source: { x, y: 0, width: 1, height: 1, elevation: 0, level: null, movementAction: "walk" }, update: async () => {},
    move: async () => { await during(token); return done; } };
  return token;
}
const plan = { arrives: true, waypoints: [{ x: 200, y: 0 }] };
let told, saved, used;
const melee = () => ({ uuid: "a", type: "attack", item: { name: "Sword", type: "weapon", system: { identifier: "sword" }, flags: {} }, attack: { type: { value: "melee" } }, range: { units: "touch" }, use: async () => { used++; } });

beforeEach(() => {
  saved = { ui: globalThis.ui, game: globalThis.game, canvas: globalThis.canvas, foundry: globalThis.foundry };
  told = []; used = 0; world.plan = plan;
  globalThis.ui = { notifications: { info: m => told.push(m), warn: m => told.push(m) } };
  globalThis.game = { ...saved.game, paused: false, combat: null, combats: [], user: { isGM: false, targets: new Set() }, users: { activeGM: null }, settings: { get: () => undefined }, i18n: { localize: k => k, format: (k, d) => `${k} ${d?.name ?? ""}`.trim() } };
  globalThis.canvas = { ...saved.canvas, scene };
  globalThis.foundry = { ...saved.foundry, utils: { ...saved.foundry?.utils, deepClone: structuredClone, setProperty: () => true } };
});
afterEach(() => { Object.assign(globalThis, saved); });

describe("walk: what cut it short", () => {
  const cut = async (during, done=true) => { const token = tokenAt(0, { during, done }); return [await walk(token, plan), takeHalted(token), takeHalted(token)]; };
  const stoppedByCore = t => { t.movement = { state: "pending", user: { isSelf: true } }; t.stopMovement(); };

  it("a neighbour's stop (`api.stopWalks`): not the player's doing, said once", async () => {
    expect(await cut(() => haltWalks())).toEqual([false, true, false]);
  });
  it("the core's movement stopped on the way (a trap that goes off)", async () => {
    expect(await cut(stoppedByCore, false)).toEqual([false, true, false]);
  });
  it("opposite: the player's own click, before or after the neighbour's stop", async () => {
    expect(await cut(t => stopWalking(t))).toEqual([false, false, false]);
    expect(await cut(t => { haltWalks(); stopWalking(t); })).toEqual([false, false, false]);
    expect(await cut(t => { stopWalking(t); haltWalks(); })).toEqual([false, false, false]);
  });
  it("opposite: the pause", async () => {
    expect(await cut(() => stopAllWalks())).toEqual([false, false, false]);
  });
  it("opposite: a move refused at its start, even after an earlier stopped one (its own window says why)", async () => {
    const token = tokenAt(0, { done: false });
    token.movement = { state: "stopped", user: { isSelf: true } };
    expect([await walk(token, plan), takeHalted(token)]).toEqual([false, false]);
  });
  it("opposite: a walk that arrives", async () => {
    expect(await cut(() => {})).toEqual([true, false, false]);
  });
});

describe("the action at the end of the walk", () => {
  const strike = (during, options) => engageWith(tokenAt(0, { during }), tokenAt(800), melee(), options);

  it("engage answers INTERRUPTED and does not use the activity", async () => {
    expect(await engage(tokenAt(0, { during: () => haltWalks() }), tokenAt(800), melee())).toBe(INTERRUPTED);
    expect(used).toBe(0);
  });
  it("the click attack: click again; an aim or a menu: choose again", async () => {
    await strike(() => haltWalks(), { clicked: true });
    await strike(() => haltWalks());
    expect([used, told]).toEqual([0, ["DND5ECOMBAT.Deplacement.ArretAttaque", "DND5ECOMBAT.Deplacement.ArretAction Hero"]]);
  });
  it("opposite: stopped by the player's own click, nothing is said; an uninterrupted walk attacks, nothing is said", async () => {
    await strike(t => stopWalking(t), { clicked: true });
    expect([used, told]).toEqual([0, []]);
    await strike(() => {}, { clicked: true });
    expect([used, told]).toEqual([1, []]);
  });
});
