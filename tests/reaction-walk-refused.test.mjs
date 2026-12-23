/**
 * MOV-183 — a walk a reaction or a maneuver gives asks before the first step; refused, what follows does not go on out of reach:
 * `reactionApproach`, `withdrawFrom` (runtime/engine/actions.mjs), the reaction itself (`handleReactionQuery`), and Bait and Switch
 * (`swapPlaces`), whose ally must not have given its place yet. Only the path, the walk and the question are replaced.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const world = vi.hoisted(() => ({ accepted: [], walked: true, walks: [] }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", async importOriginal => ({
  ...(await importOriginal()),
  planPath: () => ({ arrives: true, waypoints: [{ x: 200, y: 0 }] }),
  walk: async (token, plan, flags) => { world.walks.push(flags); if ( world.walked ) Object.assign(token._source, plan.waypoints.at(-1)); return world.walked; }
}));
vi.mock("../module/scripts/runtime/movement/move-gate.mjs", async importOriginal => ({ ...(await importOriginal()), acceptedBeforeWalk: async () => world.accepted }));
const { reactionApproach, withdrawFrom } = await import("../module/scripts/runtime/engine/actions.mjs");
const { handleReactionQuery, setReactionApproach } = await import("../module/scripts/adapter/engine/reactions.mjs");
const { swapPlaces } = await import("../module/scripts/runtime/characters/maneuver-dice.mjs");

const grid = { isGridless: false, isSquare: true, size: 100, sizeX: 100, sizeY: 100, distance: 5, units: "ft",
  getOffset: ({ x, y }) => ({ i: Math.floor(y / 100), j: Math.floor(x / 100) }), getTopLeftPoint: ({ i, j }) => ({ x: j * 100, y: i * 100 }), getCenterPoint: p => p,
  measurePath: ([a, b]) => ({ distance: Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / 20 }) };
const scene = { grid, regions: [], levels: [], tokens: [], dimensions: { sceneX: 0, sceneY: 0, sceneWidth: 2000, sceneHeight: 2000, distancePixels: 20 } };
const tokenAt = (x, name) => {
  const token = { name, isOwner: true, parent: scene, width: 1, height: 1, movementHistory: [], _source: { x, y: 0, width: 1, height: 1, elevation: 0, level: null },
    move: vi.fn(async ([to]) => { Object.assign(token._source, to); return true; }) };
  token.actor = { name, items: [], effects: [], statuses: new Set(), getActiveTokens: () => [token], system: { attributes: { movement: { units: "ft", speeds: { walk: 30 } } } } };
  return token;
};
const blade = { type: "attack", attack: { type: { value: "melee" } }, range: { value: 5, units: "ft" }, item: { name: "Blade", system: { identifier: "blade" } } };

let saved;
beforeEach(() => {
  saved = { game: globalThis.game, ui: globalThis.ui, CONFIG: globalThis.CONFIG, canvas: globalThis.canvas, fromUuid: globalThis.fromUuid };
  Object.assign(world, { accepted: [], walked: true, walks: [] });
  globalThis.game = { ...saved.game, user: { isGM: false }, combat: null, settings: { get: () => undefined }, i18n: { localize: k => k, format: k => k } };
  globalThis.ui = { notifications: { warn: () => {}, info: () => {} } };
  globalThis.CONFIG = { ...saved.CONFIG, DND5E: { ...saved.CONFIG?.DND5E, movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {} };
  globalThis.canvas = { scene, grid };
});
afterEach(() => { Object.assign(globalThis, saved); });

describe("a reaction that goes to its source first", () => {
  it("given up: no step, and null", async () => {
    world.accepted = null;
    expect(await reactionApproach(tokenAt(0, "Hero").actor, tokenAt(300, "Ogre"), blade)).toBeNull();
    expect(world.walks).toEqual([]);
  });
  it("refused on the way, still out of reach: null", async () => {
    world.walked = false;
    expect(await reactionApproach(tokenAt(0, "Hero").actor, tokenAt(300, "Ogre"), blade)).toBeNull();
  });
  it("opposite: walked, or forced (the walk carries what was accepted): within reach", async () => {
    expect(await reactionApproach(tokenAt(0, "Hero").actor, tokenAt(300, "Ogre"), blade)).toBe(true);
    world.accepted = ["proneAloft"];
    expect(await reactionApproach(tokenAt(0, "Hero").actor, tokenAt(300, "Ogre"), blade)).toBe(true);
    expect(world.walks).toEqual([{ cleared: true }, { cleared: true, accepted: ["proneAloft"] }]);
  });
  it("null stops the reaction before anything is used; false (out of reach) does not, as before", async () => {
    const use = vi.fn(async () => null);
    const actor = { uuid: "Actor.a", name: "Hero", isOwner: true, items: [], effects: [], statuses: new Set() };
    const activity = { uuid: "Actor.a.Item.i.Activity.x", type: "utility", actor, use, item: { name: "Rush", system: {}, effects: [] } };
    globalThis.fromUuid = async uuid => ({ "Actor.a": actor, [activity.uuid]: activity, "Token.o": { object: null } })[uuid] ?? null;
    const ask = () => handleReactionQuery({ actor: "Actor.a", prompt: { key: "k", data: {} }, target: "Token.o", auto: true,
      options: [{ activity: activity.uuid, name: "Rush", approach: true }] });
    setReactionApproach(async () => null);
    expect(await ask()).toBeNull();
    expect(use).not.toHaveBeenCalled();
    setReactionApproach(async () => false);
    await ask();
    expect(use).toHaveBeenCalledTimes(1);
  });
});

describe("a reaction that moves away", () => {
  it("given up: it did not move, and says why", async () => {
    world.accepted = null;
    expect(await withdrawFrom(tokenAt(100, "Archer"), tokenAt(0, "Ogre"), 0.5)).toMatchObject({ moved: false, reason: "stopped" });
    expect(world.walks).toEqual([]);
  });
  it("opposite: it moves", async () => {
    expect(await withdrawFrom(tokenAt(100, "Archer"), tokenAt(0, "Ogre"), 0.5)).toMatchObject({ moved: true });
  });
});

describe("Bait and Switch", () => {
  const item = { name: "Bait and Switch" };
  it("given up: the ally has not left its place", async () => {
    world.accepted = null;
    const self = tokenAt(0, "Hero"), ally = tokenAt(100, "Ally");
    expect(await swapPlaces(item, self, ally)).toBe(false);
    expect([self.move.mock.calls.length, ally.move.mock.calls.length]).toEqual([0, 0]);
  });
  it("opposite: accepted, both change places; refused after all, no Armor Class die follows", async () => {
    world.accepted = ["proneAloft"];
    const self = tokenAt(0, "Hero"), ally = tokenAt(100, "Ally");
    expect(await swapPlaces(item, self, ally)).toBe(true);
    expect([self._source.x, ally._source.x]).toEqual([100, 0]);
    expect(self.move.mock.calls[0][1]["dnd5e-combat"]).toEqual({ cleared: true, accepted: ["proneAloft"] });
    self.move = vi.fn(async () => false);
    expect(await swapPlaces(item, self, ally)).toBe(false);
  });
});
