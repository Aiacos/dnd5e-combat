/**
 * MOV-183 — a Prone creature that hovers never drops because it is moved (runtime/movement/altitude.mjs): it is kept at its elevation, and
 * a player's own move is left to the gate, which refuses it (tests/movement-spec-gate.test.mjs). The real altitude code, on a scene without
 * Surfaces (the ground is 0 ft).
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({ handlers: new Map(), forced: [], falls: 0 }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => world.handlers.set(hook, fn) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k, log: () => {}, notice: () => {} }));
vi.mock("../module/scripts/runtime/movement/move-gate.mjs", () => ({ forceMoveLater: (_t, _m, issues) => world.forced.push(...issues) }));
vi.mock("../module/scripts/runtime/movement/void-step.mjs", () => ({ gmVoidStep: async () => { world.falls++; }, playerVoidStep: async () => { world.falls++; } }));
vi.mock("../module/scripts/adapter/vision/plane.mjs", () => ({ isEthereal: () => false }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", () => ({ pilotOf: () => null, isIntangible: () => false }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({ continuedFlags: () => null, walkOptions: () => ({}) }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/core/movement/units.mjs", () => ({ convertLength: v => v }));
vi.mock("../module/scripts/core/movement/climb-system.mjs", () => ({ climbSystemOn: () => true }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  committedPosition: t => t._source, positionOf: p => p, tokenCenter: (t, p) => ({ x: p?.x ?? 0, y: p?.y ?? 0 })
}));

let preMove, proneAloft;
beforeAll(async () => {
  globalThis.game = { user: { isGM: false }, settings: { register: () => {}, get: () => true }, i18n: { localize: k => k } };
  globalThis.CONFIG = { Token: { movement: { defaultAction: "walk", actions: {} } } };
  const { registerAltitude, setFallAction } = await import("../module/scripts/runtime/movement/altitude.mjs");
  ({ proneAloft } = await import("../module/scripts/adapter/movement/altitude.mjs"));
  setFallAction(async () => { world.falls++; });
  registerAltitude();
  preMove = world.handlers.get("preMoveToken");
});
beforeEach(() => { Object.assign(world, { forced: [], falls: 0 }); game.user.isGM = false; });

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
