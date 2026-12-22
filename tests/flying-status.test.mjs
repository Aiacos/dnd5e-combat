/**
 * MOV-182 — the Flying condition gives a Fly Speed to a creature that has none, in the effect that carries it: dnd5e keeps a creature in
 * the air by its Fly Speed or hover only (documents/token.mjs `_isFalling`) and never reads the condition.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({ altitude: true, handlers: new Map() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => world.handlers.set(hook, fn) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {} }));

const FLY = "system.attributes.movement.fly";
let create;

beforeAll(async () => {
  globalThis.game ??= {};
  globalThis.game.settings = { get: () => world.altitude };
  globalThis.CONFIG = { DND5E: { movementUnits: { ft: { conversion: 1 }, m: { conversion: 10 / 3 } } } };
  const { registerFlyingStatus } = await import("../module/scripts/runtime/movement/flying-status.mjs");
  registerFlyingStatus();
  create = world.handlers.get("preCreateActiveEffect");
});
beforeEach(() => { world.altitude = true; });

/** An effect about to be created on a creature; returns the changes it is written with. */
function changesOf({ statuses=["flying"], changes=[], speeds={ walk: 25, fly: 0 }, units="ft", isCreature=true, documentName="Actor" }={}) {
  const effect = {
    name: "Effect", statuses: new Set(statuses), _source: { system: { changes } },
    parent: { documentName, name: "Creature", system: { isCreature, attributes: { movement: { speeds, units } } } },
    updateSource(data) { this._source.system.changes = data["system.changes"]; }
  };
  create(effect);
  return effect._source.system.changes;
}

describe("MOV-182 — the Flying condition gives a Fly Speed to a creature that has none", () => {
  it("no Fly Speed: the condition carries one equal to the walking Speed", () => {
    expect(changesOf()).toEqual([{ key: FLY, value: "25", type: "upgrade", phase: "initial" }]);
  });
  it("no walking Speed either: 30 ft, in the sheet's unit", () => {
    expect(changesOf({ speeds: { walk: 0, fly: 0 } })[0].value).toBe("30");
    expect(changesOf({ speeds: { walk: 0, fly: 0 }, units: "m" })[0].value).toBe("9");
  });
  it("an effect that carries the condition among other changes keeps them", () => {
    const other = { key: "system.attributes.ac.bonus", value: "1", type: "add" };
    expect(changesOf({ changes: [other] })).toEqual([other, expect.objectContaining({ key: FLY })]);
  });
  it("opposite: nothing added with a Fly Speed, with an effect that sets one, for another condition, a vehicle, an item, or the setting off", () => {
    expect(changesOf({ speeds: { walk: 30, fly: 60 } })).toEqual([]);
    for ( const key of [FLY, "system.attributes.movement.speeds.fly"] ) expect(changesOf({ changes: [{ key, value: "50" }] })).toHaveLength(1);
    expect(changesOf({ statuses: ["prone"] })).toEqual([]);
    expect(changesOf({ isCreature: false })).toEqual([]);
    expect(changesOf({ documentName: "Item" })).toEqual([]);
    world.altitude = false;
    expect(changesOf()).toEqual([]);
  });
});
