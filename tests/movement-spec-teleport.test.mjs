/**
 * Proofs of the Movement spec page (prive/specs/MOVEMENT.md) for teleports: what makes a destination wrong (MOV-111) and a grappler
 * that teleports (MOV-107). The runtime is loaded with the Foundry-facing modules stubbed; distances are in feet along one row.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({
  occupied: false, seen: true, antimagic: null, entries: {}, victims: [], handlers: new Map()
}));

vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  distanceBetween: (a, _b, { posB }={}) => ({ value: Math.abs((posB?.x ?? a._source.x) - a._source.x) / 20 }),
  displacementOf: (a, to) => Math.abs(to.x - a._source.x) / 20,
  tokenCenter: t => ({ x: t._source.x, y: t._source.y }),
  committedPosition: t => t._source,
  combatantFor: () => null, readBudget: () => ({}), writeBudget: async () => {}, isOwnTurn: () => false
}));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ lengthIn: v => v, readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: item => ({ entry: world.entries[item?.name] ?? null }) }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({
  cellUnder: () => null,
  dragDestination: (_victim, _token, spot) => spot
}));
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({ canSeePoint: () => world.seen, isVisionAvailable: () => true }));
vi.mock("../module/scripts/adapter/vision/illumination.mjs", () => ({ lightAt: () => null, lightOnToken: () => null }));
vi.mock("../module/scripts/runtime/movement/teleport-options.mjs", () => ({ afterTeleportOptions: () => [] }));
vi.mock("../module/scripts/runtime/movement/passengers.mjs", () => ({ carryPassengers: async () => {}, choosePassengers: async () => [] }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  loc: key => key, notice: () => {}, log: () => {}, rolledAndShown: async () => {}, tokenOfActor: () => null
}));
vi.mock("../module/scripts/runtime/turn/turn.mjs", () => ({ askAnyway: async () => false }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({ occupiedAt: () => world.occupied }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ timedWait: async () => null }));
vi.mock("../module/scripts/adapter/table/awaiting.mjs", () => ({ whileAwaiting: (_a, _k, fn) => fn() }));
vi.mock("../module/scripts/adapter/areas/barriers.mjs", () => ({ antimagicAround: () => world.antimagic, antimagicGlobeAt: () => null }));
vi.mock("../module/scripts/adapter/spells/antimagic.mjs", () => ({ antimagicRegionAt: () => null }));
vi.mock("../module/scripts/adapter/areas/self-area.mjs", () => ({ placeArrivalArea: async () => {} }));
vi.mock("../module/scripts/adapter/attack/grapple.mjs", () => ({
  grappleEffectsOf: () => [], grappleFacts: () => ({}), escapeDcOf: () => null, grapplerOf: () => null, grappleSceneOf: () => null,
  grapplingMarksOf: () => [], grapplingMarkData: () => ({}), grappledTokenOf: () => null, victimsOf: () => world.victims,
  actorOfEffect: () => null, grapplesRuleOf: () => null
}));
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ originItemOf: () => null }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", () => ({ basicActionOf: () => null }));
vi.mock("../module/scripts/adapter/attack/grapple-rules.mjs", () => ({ inescapableFor: () => false }));
vi.mock("../module/scripts/adapter/monsters/swallow.mjs", () => ({ swallowerOf: () => null }));
vi.mock("../module/scripts/runtime/monsters/swallow.mjs", () => ({ escapeSwallow: async () => {} }));
vi.mock("../module/scripts/adapter/effects/escape.mjs", () => ({ escapableRestraintsOf: () => [] }));
vi.mock("../module/scripts/runtime/effects/action-end.mjs", () => ({ ownEndingsOf: () => [], endOwn: async () => {} }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({
  route: (hook, fn) => world.handlers.set(hook, [...(world.handlers.get(hook) ?? []), fn])
}));

let teleportIssues, registerGrapple;

beforeAll(async () => {
  globalThis.CONFIG ??= {};
  globalThis.CONFIG.Token = { movement: { actions: { walk: {}, fly: {}, blink: { teleport: true }, displace: { teleport: true } } } };
  globalThis.game ??= {};
  ({ teleportIssues } = await import("../module/scripts/runtime/movement/teleport.mjs"));
  ({ registerGrapple } = await import("../module/scripts/runtime/attack/grapple.mjs"));
  registerGrapple();
});

beforeEach(() => Object.assign(world, { occupied: false, seen: true, antimagic: null, entries: {}, victims: [] }));

/* -------------------------------------------- */

/** Misty Step as dnd5e gives it: a native teleport of 30 ft. 20 px = 1 ft along the row. */
const mistyStep = { type: "teleport", teleport: { value: 30, units: "ft" }, item: { name: "Misty Step" } };
const caster = () => ({ name: "Mage", parent: { grid: { units: "ft" } }, _source: { x: 0, y: 0, elevation: 0 } });
const reasons = (activity, to) => teleportIssues(activity, caster(), { x: to, y: 0 }).map(i => i.notice);

describe("MOV-111 — a teleport's destination: in range, unoccupied, seen, outside an antimagic field", () => {
  it("a free space 30 ft away that the creature sees is accepted", () => {
    expect(reasons(mistyStep, 600)).toEqual([]);
  });

  it("opposite: beyond the range, on an occupied space, out of sight, or from an antimagic field, each is a reason to refuse", () => {
    expect(reasons(mistyStep, 700)).toEqual(["Retour.TropLoin"]);
    world.occupied = true;
    expect(reasons(mistyStep, 200)).toEqual(["Retour.CaseOccupee"]);
    world.occupied = false;
    world.seen = false;
    expect(reasons(mistyStep, 200)).toEqual(["Retour.NonVue"]);
    world.seen = true;
    world.antimagic = { name: "Antimagic Field" };
    expect(reasons(mistyStep, 200)).toEqual(["Retour.Antimagie"]);
  });

  it("an item that teleports where the creature cannot see (`teleport.unseen`, Dimension Door) is not refused for sight", () => {
    world.seen = false;
    world.entries["Dimension Door"] = { teleport: { distance: 500, units: "ft", unseen: true } };
    const door = { type: "utility", item: { name: "Dimension Door" }, range: {} };
    expect(reasons(door, 200)).toEqual([]);
  });
});

/* -------------------------------------------- */

describe("MOV-107 — a grappler that teleports drags nobody", () => {
  const victim = () => ({ name: "Victim", _source: { x: 100, y: 0, elevation: 0 }, move: vi.fn(async () => {}) });
  const moved = async (action) => {
    const grappler = { name: "Grappler", _source: { x: 200, y: 0, elevation: 0 } };
    const movement = { origin: { x: 0, y: 0, elevation: 0 }, passed: { waypoints: [{ x: 200, y: 0, action }] } };
    for ( const fn of world.handlers.get("moveToken") ) await fn(grappler, movement, {});
  };

  it("a grappler that teleports (blink) or is displaced leaves its victim where it is", async () => {
    for ( const action of ["blink", "displace"] ) {
      const held = victim();
      world.victims = [held];
      await moved(action);
      expect(held.move, action).not.toHaveBeenCalled();
    }
  });

  it("opposite: a grappler that walks or flies drags its victim the same way", async () => {
    for ( const action of ["walk", "fly"] ) {
      const held = victim();
      world.victims = [held];
      await moved(action);
      expect(held.move, action).toHaveBeenCalledWith([expect.objectContaining({ x: 300, y: 0, action: "displace" })], expect.anything());
    }
  });
});
