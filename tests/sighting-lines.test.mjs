import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

/** Core#493: what Search and passive Perception read of a hidden creature part of whose space shows (`sightingOf`). */
const world = { view: null, walled: () => false, lights: {}, centreLight: null };
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({ canLocate: () => false, viewBetween: () => world.view,
  hasLineOfSight: (point, target, level, { end }) => !world.walled(end) }));
vi.mock("../module/scripts/adapter/vision/illumination.mjs", () => ({ tokenPoint: () => ({ x: 0, y: 0 }), sensesToward: () => ({}),
  perceivedAt: (observer, end) => world.lights[end.name], perceivedOnToken: () => world.centreLight }));
vi.mock("../module/scripts/adapter/vision/cone.mjs", () => ({ outsideCone: () => false }));
vi.mock("../module/scripts/adapter/vision/hide.mjs", () => ({ hiddenEffectsOf: () => [], OUT_OF_ACTION: [] }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ committedPosition: () => ({}) }));
vi.mock("../module/scripts/adapter/movement/bodies.mjs", () => ({ isObjectToken: () => false }));
vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ areEnemies: () => true }));
vi.mock("../module/scripts/adapter/damage/defenses.mjs", () => ({ hardToPerceive: () => false }));

const DARK = { perceived: 0, perceptionDisadvantage: false }, DIM = { perceived: 1, perceptionDisadvantage: true };
const BRIGHT = { perceived: 2, perceptionDisadvantage: false };

describe("sightingOf: the best lit of the parts that show", () => {
  let sightingOf;
  const observer = { parent: {}, actor: null };
  beforeAll(async () => { ({ sightingOf } = await import("../module/scripts/adapter/vision/search.mjs")); });
  beforeEach(() => {
    Object.assign(world, { walled: () => false, lights: { a: DARK, b: DIM, c: BRIGHT }, centreLight: BRIGHT });
  });
  const look = (...names) => {
    world.view = { blocked: { fog: false }, centre: { fog: true }, lines: names.map(name => ({ eye: null, end: name && { name } })) };
    return sightingOf(observer, {});
  };
  it("a dark corner first, a lit one after: it can be found, without Disadvantage", () => {
    expect(look("a", "b", "c")).toEqual({ sensed: false, seeable: true, disadvantage: false });
  });
  it("only a dim corner shows: with Disadvantage; the lit centre read from a corner of the observer wins", () => {
    expect(look("a", "b")).toEqual({ sensed: false, seeable: true, disadvantage: true });
    expect(look("b", null).disadvantage).toBe(false);
  });
  it("only dark corners show, or a wall stops the line: not found, the centre being in the fog", () => {
    expect(look("a").seeable).toBe(false);
    world.walled = end => !!end;
    expect(look("c").seeable).toBe(false);
  });
});
