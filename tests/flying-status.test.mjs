/**
 * MOV-182 — the Flying condition gives a Fly Speed to a creature that does not fly by itself, in the effect that carries it: dnd5e keeps
 * a creature in the air by its Fly Speed or hover only (documents/token.mjs `_isFalling`) and never reads the condition. MOV-22 — the
 * token HUD's Fly mode lends the same Speed. Both are written from the base walking Speed.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({ altitude: true, handlers: new Map() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, fn) => world.handlers.set(hook, fn) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {} }));

const FLY = "system.attributes.movement.fly";
const HOVER = { key: "system.attributes.movement.hover", value: "true", type: "override", phase: "initial" };
const lent = value => ({ key: FLY, value: String(value), type: "upgrade", phase: "initial" });
let grantSpeedFor;

beforeAll(async () => {
  globalThis.game ??= {};
  globalThis.game.settings = { get: () => world.altitude };
  globalThis.game.i18n = { format: k => k, localize: k => k };
  globalThis.CONFIG = {
    DND5E: { movementUnits: { ft: { conversion: 1 }, m: { conversion: 10 / 3 } } },
    Token: { movement: { actions: { fly: { label: "Fly" } } } }
  };
  const { registerFlyingStatus } = await import("../module/scripts/runtime/movement/flying-status.mjs");
  ({ grantSpeedFor } = await import("../module/scripts/adapter/movement/altitude.mjs"));
  registerFlyingStatus();
});
beforeEach(() => { world.altitude = true; });

/** A creature: `base` its sheet's Speeds, `speeds` those prepared of the moment. */
const creature = ({ base={ walk: "25" }, speeds={ walk: 25, fly: 0 }, units="ft", isCreature=true, fromSpecies }={}) => ({
  documentName: "Actor", name: "Creature", _source: { system: { attributes: { movement: { speeds: base } } } },
  system: { isCreature, attributes: { movement: { speeds, units, fromSpecies } } }
});

function effectOn(parent, { statuses=["flying"], changes=[], ...rest }={}) {
  return {
    name: "Effect", statuses: new Set(statuses), transfer: false, type: "base", parent, _source: { system: { changes }, flags: {} }, ...rest,
    updateSource(data) {
      for ( const [key, value] of Object.entries(data) ) {
        if ( key === "system.changes" ) this._source.system.changes = value;
        else this._source.flags["dnd5e-combat"] = value;
      }
    }
  };
}

/** The changes an effect is created with. */
function created(parent, data) {
  const effect = effectOn(parent, data);
  world.handlers.get("preCreateActiveEffect")(effect);
  return effect._source.system.changes;
}

describe("MOV-182 — the Flying condition gives a Fly Speed to a creature that does not fly by itself", () => {
  it("no Fly Speed: the condition carries one equal to the walking Speed", () => {
    expect(created(creature())).toEqual([lent(25)]);
  });
  it("no walking Speed either: 30 ft, in the sheet's unit", () => {
    const base = { walk: "" }, speeds = { walk: 0, fly: 0 };
    expect(created(creature({ base, speeds }))).toEqual([lent(30)]);
    expect(created(creature({ base, speeds, units: "m" }))).toEqual([lent(9)]);
  });
  it("an effect that carries the condition among other changes keeps them", () => {
    const other = { key: "system.attributes.ac.bonus", value: "1", type: "add" };
    expect(created(creature(), { changes: [other] })).toEqual([other, lent(25)]);
  });
  it("a Fly Speed that may end first (the token HUD's Fly mode, a spell, another Flying effect) does not count: the condition carries its own", () => {
    expect(created(creature({ speeds: { walk: 25, fly: 25 } }))).toEqual([lent(25)]);
    expect(created(creature({ speeds: { walk: 25, fly: 60 } }))).toEqual([lent(25)]);
  });
  it("the base walking Speed is written, not the prepared one: a bonus, a penalty or Grappled is not counted twice nor kept", () => {
    for ( const walk of [35, 12.5, 10, 0] ) expect(created(creature({ speeds: { walk, fly: 0 } }))).toEqual([lent(25)]);
    expect(created(creature({ base: { walk: "" }, fromSpecies: { walk: 35 }, speeds: { walk: 20, fly: 0 } }))).toEqual([lent(35)]);
  });
  it("opposite: nothing for a creature that flies by itself, an effect that sets a Fly Speed, another condition, a vehicle, or the setting off", () => {
    expect(created(creature({ base: { walk: "30", fly: "60" }, speeds: { walk: 30, fly: 60 } }))).toEqual([]);
    expect(created(creature({ base: { walk: "30", fly: "60" }, speeds: { walk: 0, fly: 0 } }))).toEqual([]);   // Grappled: it still is a flier
    expect(created(creature({ base: { walk: "30", fly: "@attributes.movement.speeds.walk" } }))).toEqual([]);
    expect(created(creature({ fromSpecies: { fly: 50 } }))).toEqual([]);
    for ( const key of [FLY, "system.attributes.movement.speeds.fly"] ) expect(created(creature(), { changes: [{ key, value: "50" }] })).toHaveLength(1);
    expect(created(creature(), { statuses: ["prone"] })).toEqual([]);
    expect(created(creature({ isCreature: false }))).toEqual([]);
    world.altitude = false;
    expect(created(creature())).toEqual([]);
  });
});

describe("MOV-182 — the Flying condition carried by an item, or added to an effect that exists", () => {
  const item = parent => ({ documentName: "Item", name: "Wings", parent });
  it("an effect an item passes on: created on the item, or with the item that arrives", () => {
    expect(created(item(creature()), { transfer: true })).toEqual([lent(25)]);
    const worn = item(creature());
    worn.effects = [effectOn(worn, { transfer: true })];
    world.handlers.get("preCreateItem")(worn);
    expect(worn.effects[0]._source.system.changes).toEqual([lent(25)]);
  });
  it("an item handed on: the Speed is written again for its new bearer, taken out for one that flies by itself", () => {
    const arrives = bearer => {
      const worn = item(bearer);
      const effect = effectOn(worn, { transfer: true, changes: [lent(25)] });
      effect._source.flags["dnd5e-combat"] = { flyingSpeed: "25" };
      worn.effects = [effect];
      world.handlers.get("preCreateItem")(worn);
      return effect._source.system.changes;
    };
    expect(arrives(creature({ base: { walk: "40" } }))).toEqual([lent(40)]);
    expect(arrives(creature({ base: { walk: "40", fly: "40" } }))).toEqual([]);
    expect(arrives(null)).toEqual([lent(25)]);
  });
  it("opposite: an item on nobody, an effect it does not pass on, an enchantment", () => {
    expect(created(item(null), { transfer: true })).toEqual([]);
    expect(created(item(creature()), { transfer: false })).toEqual([]);
    expect(created(item(creature()), { transfer: true, type: "enchantment" })).toEqual([]);
  });
  it("an effect edited: the condition added brings the Speed, taken out it takes it away; other edits touch nothing", () => {
    const update = world.handlers.get("preUpdateActiveEffect");
    const other = { key: "system.attributes.ac.bonus", value: "1", type: "add" };
    const effect = effectOn(creature(), { statuses: ["prone"], changes: [other] });
    const added = { statuses: ["prone", "flying"] };
    update(effect, added);
    expect(added.system.changes).toEqual([other, lent(25)]);
    expect(added.flags["dnd5e-combat"].flyingSpeed).toBe("25");
    const flying = effectOn(creature(), { changes: [other, lent(25)] });
    flying._source.flags["dnd5e-combat"] = { flyingSpeed: "25" };
    const same = { name: "New name", statuses: ["flying"] };
    update(flying, same);
    expect(same).toEqual({ name: "New name", statuses: ["flying"] });
    const removed = { statuses: [], system: { changes: [other, lent(25)] } };
    update(flying, removed);
    expect(removed.system.changes).toEqual([other]);
    expect(removed.flags["dnd5e-combat"].flyingSpeed).toBeNull();
  });
});

describe("MOV-182 — the Hovering condition gives the same Fly Speed, and hover", () => {
  it("alone, by hand or passed on by an item; a creature that flies by itself gets hover only", () => {
    expect(created(creature(), { statuses: ["hovering"] })).toEqual([lent(25), HOVER]);
    expect(created({ documentName: "Item", name: "Boots", parent: creature() }, { statuses: ["hovering"], transfer: true })).toEqual([lent(25), HOVER]);
    expect(created(creature({ base: { walk: "30", fly: "60" } }), { statuses: ["hovering"] })).toEqual([HOVER]);
  });
  it("with Flying in the same effect: one Speed; Hovering taken out leaves the Speed and drops hover, both taken out leave nothing", () => {
    const effect = effectOn(creature(), { statuses: ["flying", "hovering"] });
    world.handlers.get("preCreateActiveEffect")(effect);
    expect(effect._source.system.changes).toEqual([lent(25), HOVER]);
    const update = statuses => { const changes = { statuses }; world.handlers.get("preUpdateActiveEffect")(effect, changes); return changes.system?.changes; };
    expect(update(["flying"])).toEqual([lent(25)]);
    expect(update(["hovering"])).toBeUndefined();   // the same Speed and hover: nothing to write
    expect(update([])).toEqual([]);
  });
  it("Hovering added to a Flying effect that exists adds hover, the Speed stays single", () => {
    const effect = effectOn(creature());
    world.handlers.get("preCreateActiveEffect")(effect);
    const changes = { statuses: ["flying", "hovering"] };
    world.handlers.get("preUpdateActiveEffect")(effect, changes);
    expect(changes.system.changes).toEqual([lent(25), HOVER]);
  });
  it("opposite: Flying alone sets no hover; an effect that sets hover and a Fly Speed itself gets nothing", () => {
    expect(created(creature())).toEqual([lent(25)]);
    const own = [{ key: FLY, value: "60", type: "upgrade" }, { ...HOVER, type: "upgrade" }];
    expect(created(creature(), { statuses: ["hovering"], changes: own })).toEqual(own);
  });
});

describe("MOV-22 — the Speed the token HUD's Fly mode lends", () => {
  it("is the base walking Speed, whatever the penalties and bonuses of the moment", async () => {
    for ( const walk of [35, 10, 0] ) {
      const actor = { ...creature({ speeds: { walk, fly: 0 } }), createEmbeddedDocuments: vi.fn() };
      expect(await grantSpeedFor({ actor }, "fly")).toBe(true);
      expect(actor.createEmbeddedDocuments.mock.calls[0][1][0].system.changes).toEqual([lent(25)]);
    }
  });
});
