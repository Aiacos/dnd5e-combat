/**
 * MOV-183 — a Prone creature that hovers never drops because it is moved (runtime/movement/altitude.mjs): it is kept at its elevation, and
 * a player's own move is left to the gate, which refuses it (tests/movement-spec-gate.test.mjs). The real altitude code, on a scene without
 * Surfaces (the ground is 0 ft).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({ handlers: new Map(), forced: [], falls: 0, accepted: [], asked: 0, decide: null }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => world.handlers.set(hook, fn) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k, log: () => {}, notice: () => {} }));
vi.mock("../module/scripts/runtime/movement/move-gate.mjs", () => ({ forceMoveLater: (_t, _m, issues) => world.forced.push(...issues),
  acceptedBeforeWalk: async () => { world.asked++; return world.accepted; }, 
  moveOnceDecided: (token, waypoints, options) => (world.decide ? world.decide(token, waypoints, options) : token.move(waypoints, options)) }));
vi.mock("../module/scripts/runtime/movement/void-step.mjs", () => ({ gmVoidStep: async () => { world.falls++; }, playerVoidStep: async () => { world.falls++; } }));
vi.mock("../module/scripts/adapter/vision/plane.mjs", () => ({ isEthereal: () => false }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", () => ({ pilotOf: () => null, isIntangible: () => false }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({ continuedFlags: () => null, walkOptions: () => ({}), moveKeepingFlags: (token, waypoints, options) => token.move(waypoints, options) }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/core/movement/units.mjs", () => ({ convertLength: v => v }));
vi.mock("../module/scripts/core/movement/climb-system.mjs", () => ({ climbSystemOn: () => true }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  committedPosition: t => t._source, positionOf: p => p, tokenCenter: (t, p) => ({ x: p?.x ?? 0, y: p?.y ?? 0 })
}));

let preMove, preUpdate, proneAloft, takeFlight;
beforeAll(async () => {
  globalThis.game = { user: { isGM: false }, settings: { register: () => {}, get: () => true }, i18n: { localize: k => k } };
  globalThis.CONFIG = { Token: { movement: { defaultAction: "walk", actions: {} } } };
  const { registerAltitude, setFallAction, takeFlight: land } = await import("../module/scripts/runtime/movement/altitude.mjs");
  ({ proneAloft } = await import("../module/scripts/adapter/movement/altitude.mjs"));
  setFallAction(async () => { world.falls++; });
  registerAltitude();
  takeFlight = land;
  preUpdate = world.handlers.get("preUpdateToken");
  globalThis.ui = { notifications: { warn: () => {} } };
  preMove = world.handlers.get("preMoveToken");
});
beforeEach(() => { Object.assign(world, { forced: [], falls: 0, accepted: [], asked: 0, decide: null }); game.user.isGM = false; });

/** A Prone creature, crawling as the engine leaves it, its Speeds other than walking at 0. */
const creature = ({ hover=true, statuses=["prone"], elevation=10, mode="crawl" }={}) => ({
  name: "Creature", movementAction: mode, _source: { x: 0, y: 0, elevation, level: null, movementAction: mode, depth: 1 },
  parent: { grid: { distance: 5, units: "ft" } }, move: vi.fn(async () => true),
  actor: { statuses: new Set(statuses), effects: [], system: { attributes: { movement: { hover, speeds: { walk: 30, fly: 0 } } } } }
});
const to = (token, x, elevation, action=token.movementAction) => ({
  origin: { ...token._source }, passed: { waypoints: [{ x, y: 0, elevation, level: null, action }] }, pending: { waypoints: [] } });
const FORCED = { "dnd5e-combat": { forcedMove: true } };
const settled = () => new Promise(r => setTimeout(r, 0));

/** The move goes as asked: neither corrected, nor started again, nor followed by a fall. */
async function goes(token, movement, operation={}) {
  expect(preMove(token, movement, operation)).toBe(true);
  await settled();
  expect(token.move).not.toHaveBeenCalled();
  expect(world.falls).toBe(0);
}

describe("MOV-183 — landing while Prone in midair is a move like any other", () => {
  /** In the flying mode a player chose again in the token HUD; every move is refused by the gate unless it was accepted. */
  const flying = () => {
    const t = creature({ mode: "fly" });
    t.actor.hasConditionEffect = () => true;
    t.actor.effects.filter = () => [];
    t.move = vi.fn(async ([to], options) => { Object.assign(t._source, to); return !!options; });
    t.update = vi.fn(async changes => { Object.assign(t._source, changes); t.movementAction = changes.movementAction; });
    return t;
  };
  const LANDINGS = { "« Land » of the menu": t => takeFlight(t, "land"), "a ground mode of the token HUD": t => { preUpdate(t, { movementAction: "crawl" }, {}); } };
  for ( const [name, landing] of Object.entries(LANDINGS) ) {
    it(`${name}: given up, it stays in the air — no move, not even the displace step`, async () => {
      world.accepted = null;
      const t = flying();
      await landing(t);
      await settled();
      expect([t.move.mock.calls.length, t.update.mock.calls.length, world.asked]).toEqual([0, 0, 1]);
      expect(t._source.elevation).toBe(10);
    });
    it(`${name}: forced, it lands, and the gate knows it was accepted`, async () => {
      world.accepted = ["proneAloft"];
      const t = flying();
      await landing(t);
      await settled();
      expect(t.move.mock.calls.map(c => c[1]["dnd5e-combat"])).toEqual([{ altitude: true, forcedMove: true }]);
      expect([t._source.elevation, t.movementAction, world.falls]).toEqual([0, "crawl", 0]);
    });
  }
  it("refused by another rule (movement used up) or behind an attack: nothing before the answer; given up, no displace step", async () => {
    let answer;
    world.decide = () => new Promise(r => { answer = r; });
    const t = flying(), landing = takeFlight(t, "land");
    await settled();
    expect([t.move.mock.calls.length, t._source.elevation, t.movementAction]).toEqual([0, 10, "fly"]);
    answer(null);
    expect(await landing).toBe(false);
    expect([t.move.mock.calls.length, t._source.elevation, t.movementAction]).toEqual([0, 10, "fly"]);
  });
  it("forced: on the ground, in a ground mode", async () => {
    world.decide = async (token, [to]) => !!Object.assign(token._source, to);
    const t = flying();
    expect(await takeFlight(t, "land")).toBe(true);
    expect([t._source.elevation, t.movementAction]).toEqual([0, "crawl"]);
  });
  it("opposite: blocked by a surface, the displace step", async () => {
    world.decide = async () => false;
    const t = flying();
    await takeFlight(t, "land");
    expect(t.move.mock.calls.map(c => c[0][0].action)).toEqual(["displace"]);
    expect(t._source.elevation).toBe(0);
  });
  it("opposite: a change of mode without a vertical move asks nothing", async () => {
    const t = flying();
    t._source.elevation = 0;
    await takeFlight(t, "land");
    expect(world.asked).toBe(0);
  });
});

describe("MOV-183 — a Prone hoverer is moved at its elevation, never dropped", () => {
  it("the GM's drag keeps it aloft, at 10 ft as at 5 ft", async () => {
    game.user.isGM = true;
    for ( const elevation of [10, 5] ) { const t = creature({ elevation }); await goes(t, to(t, 100, elevation)); }
  });
  it("a player's forced move keeps it aloft, without a fall", async () => {
    const t = creature();
    await goes(t, to(t, 100, 10), FORCED);
  });
  it("a player's own move, sideways or up, is left untouched to the gate: no other window, no fall", async () => {
    for ( const [x, elevation] of [[100, 10], [0, 20], [0, 0]] ) { const t = creature(); await goes(t, to(t, x, elevation)); }
    expect(world.forced).toEqual([]);
  });
  it("forced down to the ground, or set down by the GM: it lands, without a fall", async () => {
    const t = creature();
    await goes(t, to(t, 0, 0), FORCED);
    game.user.isGM = true;
    const other = creature();
    await goes(other, to(other, 0, 0));
  });
  it("opposite: without hover, a player's Prone creature in the air still falls", async () => {
    const t = creature({ hover: false });
    expect(preMove(t, to(t, 100, 10), {})).toBe(false);
    await settled();
    expect(world.falls).toBe(1);
  });
  it("opposite: on the ground, a Prone hoverer crawls like anyone", async () => {
    const t = creature({ elevation: 0 });
    expect(proneAloft(t)).toBe(false);
    await goes(t, to(t, 100, 0));
  });
  it("Prone in midair: hover, Prone and above the ground, in a mode that belongs to the ground or the air", () => {
    expect(proneAloft(creature())).toBe(true);
    expect(proneAloft(creature({ mode: "fly" }))).toBe(true);
    expect(proneAloft(creature({ statuses: [] }))).toBe(false);
    expect(proneAloft(creature({ hover: false }))).toBe(false);
    expect(proneAloft(creature({ mode: "climb" }))).toBe(false);
  });
});
