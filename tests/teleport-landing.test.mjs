/**
 * An accepted teleport lands on its space whatever stands on the way; one the core refuses is not done (its use is given back); a space off
 * the scene is neither accepted nor forced; a player's request only carries a creature that stood beside the caster.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const world = vi.hoisted(() => ({ routes: {}, docs: {} }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => { world.routes[hook] = fn; } }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k, log: () => {}, notice: () => {}, logQuiet: () => {}, viaActiveGM: async () => 0 }));
vi.mock("../module/scripts/adapter/movement/bodies.mjs", () => ({ isObjectToken: () => false }));
vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ areEnemies: () => false }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({ dragDestination: (_doc, _caster, at) => at }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ distanceBetween: () => ({ value: 5 }) }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ lengthIn: v => v }));
vi.mock("../module/scripts/adapter/attack/grapple.mjs", () => ({ victimsOf: () => [] }));
vi.mock("../module/scripts/adapter/summons/mount.mjs", () => ({ riderOf: () => null }));
vi.mock("../module/scripts/adapter/movement/teleport-with.mjs", () => ({ tokenBox: () => ({}) }));
vi.mock("../module/scripts/core/engine/requests.mjs", () => ({ needsCheck: user => !!user, actsFor: () => true }));

const { blinkTo, offScene, onPreTeleport } = await import("../module/scripts/runtime/movement/teleport-landing.mjs");
const { registerPassengers, PASSENGERS_QUERY } = await import("../module/scripts/runtime/movement/passengers.mjs");

const scene = { grid: { size: 100 } };
/** `answer`: what the core says of the move; it moves the token unless it is false. */
const token = (uuid, x, answer=true) => {
  const t = { uuid, name: uuid, parent: scene, actor: { system: { attributes: { hp: { value: 5 } } } }, _source: { x, y: 0, elevation: 10 } };
  t.move = vi.fn(async ([to]) => { if ( answer ) Object.assign(t._source, to); return answer; });
  t.getMovementOrigin = at => ({ x: at.x + 50, y: at.y + 50 });
  return (world.docs[uuid] = t);
};

beforeEach(() => {
  world.docs = {};
  vi.stubGlobal("CONFIG", { queries: {}, Token: { movement: { actions: { walk: {}, blink: { teleport: true }, displace: { teleport: true } } } } });
  vi.stubGlobal("fromUuidSync", uuid => world.docs[uuid] ?? null);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("the landing", () => {
  it("accepted: walls and floors do not hold it back, an occupied space still does; forced: nothing does", async () => {
    const t = token("t", 0);
    expect(await blinkTo(t, { x: 600, y: 0 })).toBe(true);
    expect(t.move.mock.calls[0][0][0]).toMatchObject({ x: 600, y: 0, elevation: 10, action: "blink" });
    expect(t.move.mock.calls[0][1].constrainOptions).toEqual({ ignoreWalls: true });
    await blinkTo(t, { x: 0, y: 0 }, { forced: true });
    expect(t.move.mock.calls[1][1].constrainOptions).toEqual({ ignoreWalls: true, ignoreTokens: true });
  });

  it("the core refuses the move: not done; its own space chosen: done", async () => {
    const t = token("t", 0, false);
    expect(await blinkTo(t, { x: 600, y: 0 })).toBe(false);
    expect(await blinkTo(t, { x: 0, y: 0 })).toBe(true);
  });

  it("a space off the scene is told, one inside is not", () => {
    vi.stubGlobal("canvas", { dimensions: { rect: { contains: x => (x >= 0) && (x < 1000) } } });
    const t = token("t", 0);
    expect(offScene(t, { x: -100, y: 0 })).toBe(true);
    expect(offScene(t, { x: 900, y: 0 })).toBe(false);
  });

  it("dnd5e's own planning is opened to the walls, another token's is left alone", async () => {
    const mine = {}, planning = { object: mine, constrainOptions: {} };
    vi.stubGlobal("canvas", { tokens: { _movementPlanningContext: null } });
    onPreTeleport({}, { tokens: [mine] });
    canvas.tokens._movementPlanningContext = planning;   // opened right after the hook
    await Promise.resolve();
    expect(planning.constrainOptions).toEqual({ ignoreWalls: true });
    planning.constrainOptions = {};
    onPreTeleport({}, { tokens: [{}] });
    await Promise.resolve();
    expect(planning.constrainOptions).toEqual({});
  });
});

describe("a player's request to carry a passenger", () => {
  const ask = (caster, doc, d, user={ name: "P" }) => CONFIG.queries[PASSENGERS_QUERY]({ caster: caster.uuid, passengers: [{ token: doc.uuid, dx: d, dy: 0 }] }, { user });
  const jump = (caster, to, action="blink") => {
    const origin = { x: caster._source.x, y: 0 };
    caster._source.x = to;
    world.routes.moveToken(caster, { origin, passed: { waypoints: [{ x: to, y: 0, action }] } });
  };
  beforeEach(() => registerPassengers());

  it("a creature that stood beside the caster is carried, once, even if the caster's height was put right after the jump", async () => {
    const caster = token("caster", 0), ally = token("ally", 100);
    jump(caster, 600);
    jump(caster, 600, "displace");
    expect(await ask(caster, ally, 100)).toBe(1);
    expect(ally._source.x).toBe(700);
    expect(await ask(caster, ally, 100)).toBe(0);
  });

  it("opposite: one that stood elsewhere, or a caster that walked, carries nobody; the GM's own request is not checked", async () => {
    const caster = token("caster2", 0), far = token("far", 1500), near = token("near", 100);
    jump(caster, 600, "walk");
    expect(await ask(caster, near, 100)).toBe(0);
    caster._source.x = 0;
    jump(caster, 600);
    expect(await ask(caster, far, 100)).toBe(0);
    expect(far._source.x).toBe(1500);
    expect(await ask(caster, far, 100, null)).toBe(1);
  });
});
