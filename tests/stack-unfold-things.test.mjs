/**
 * STK-98: the chip of a thing of the dynamic stack never outlives what justifies it (ui/stack-unfold-things.mjs `thingsStand`): still there
 * for this user, the same token, and with a menu — what gave it its chip (`thingsAt`).
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

const world = {};
vi.mock("../module/scripts/adapter/movement/door-click.mjs", () => ({ clickDoor: vi.fn() }));
vi.mock("../module/scripts/ui/menu-entries-place.mjs", () => ({ hoveredDoor: () => null }));
vi.mock("../module/scripts/ui/menu-declared.mjs", () => ({ declaredAt: () => world.declared, declaredEntries: t => t.entries, declaredToken: t => t.body ?? null }));
vi.mock("../module/scripts/ui/menu-stack.mjs", () => ({ doorsAt: () => world.doors, portraitOf: t => ({ name: t.id }) }));
vi.mock("../module/scripts/ui/menu-target.mjs", () => ({ doorTarget: wall => ({ kind: "door", document: wall.document }), entriesOf: () => world.doorEntries }));
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ actingToken: () => world.me }));
const { thingsAt, thingsStand } = await import("../module/scripts/ui/stack-unfold-things.mjs");

const kept = { game: globalThis.game, canvas: globalThis.canvas };
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
const point = { x: 1, y: 1 };
const chest = (more={}) => ({ kind: "declared", id: "chest", declared: {}, point, entries: ["Open"], ...more });
beforeEach(() => {
  globalThis.game = { user: { isGM: false } };
  globalThis.canvas = { tokens: { controlled: [] } };
  Object.assign(world, { me: { id: "me" }, declared: [chest()], doors: [{ document: { uuid: "door" } }], doorEntries: ["Open"] });
});

describe("STK-98: are a pile's things still there?", () => {
  it("nothing changed: they stand; no thing at all: nothing to ask", () => {
    const things = thingsAt(point);
    expect(things.map(t => t.id)).toEqual(["door", "chest"]);
    expect(thingsStand(things)).toBe(true);
    expect(thingsStand([])).toBe(true);
  });
  it("a chest or a door that has nothing left to offer: the pile folds", () => {
    const things = thingsAt(point);
    world.declared = [chest({ entries: [] })];
    expect(thingsStand(things)).toBe(false);
    world.declared = [chest()];
    expect(thingsStand(things)).toBe(true);
    world.doorEntries = [];
    expect(thingsStand(things)).toBe(false);
  });
  it("no longer declared, now another token, or no token in hand any more: the pile folds", () => {
    const things = thingsAt(point);
    world.declared = [];
    expect(thingsStand(things)).toBe(false);
    world.declared = [chest({ body: { id: "trap" } })];
    expect(thingsStand(things)).toBe(false);
    world.declared = [chest()];
    world.me = null;
    expect(thingsStand(things)).toBe(false);
  });
});
