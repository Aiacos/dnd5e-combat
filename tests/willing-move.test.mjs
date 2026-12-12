import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * §594: moment `movesWillingly` — the bearer of an effect takes damage when it moves of its own accord a given distance in all while
 * carrying it, then the effect ends. Invented content only.
 */
import { willingDistance, accrueWillingMove } from "../module/scripts/core/movement/willing-move.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";
import { buildEntry } from "../module/scripts/core/content/recipes.mjs";

const FACTORS = { ft: 1, m: 10 / 3, mi: 5280, km: 10000 / 3 };

describe("willing distance (core)", () => {
  it("counts walked, flown, climbed segments; not teleport actions unless self-propelled", () => {
    expect(willingDistance([{ distance: 5, teleport: false }, { distance: 5, teleport: false }])).toBe(10);
    // Pushed, pulled, carried by a mount, dragged: `displace` — a teleport action.
    expect(willingDistance([{ distance: 10, teleport: true }])).toBe(0);
    // A climb onto a ledge, a change of altitude: `displace` made by the creature itself.
    expect(willingDistance([{ distance: 5, teleport: true, selfPropelled: true }, { distance: 5, teleport: true }])).toBe(5);
    expect(willingDistance([{ distance: 0, teleport: false }, { distance: -3, teleport: false }])).toBe(0);
  });

  it("cumulates over the effect's life, through the unit conversion", () => {
    const five = { value: 5, units: "ft" };
    expect(accrueWillingMove(null, { value: 5, units: "ft" }, five, FACTORS)).toEqual({ moved: { value: 5, units: "ft" }, reached: true });
    const half = accrueWillingMove(null, { value: 2.5, units: "ft" }, five, FACTORS);
    expect(half.reached).toBe(false);
    expect(accrueWillingMove(half.moved, { value: 2.5, units: "ft" }, five, FACTORS).reached).toBe(true);
    // A scene in metres: one square of 1.5 m is 5 ft.
    expect(accrueWillingMove(null, { value: 1.5, units: "m" }, five, FACTORS).reached).toBe(true);
    // A threshold in metres against a scene in feet: 3 m = 10 ft.
    const three = { value: 3, units: "m" };
    expect(accrueWillingMove(null, { value: 5, units: "ft" }, three, FACTORS).reached).toBe(false);
    expect(accrueWillingMove({ value: 1.5, units: "m" }, { value: 5, units: "ft" }, three, FACTORS).reached).toBe(true);
    // Nothing willing this time: never reached, even with an old total above the threshold.
    expect(accrueWillingMove({ value: 9, units: "ft" }, { value: 0, units: "ft" }, five, FACTORS).reached).toBe(false);
  });
});

describe("declaration (schema)", () => {
  const good = { on: "movesWillingly", via: "effect", distance: { value: 5, units: "ft" },
    do: [{ type: "damage", to: "bearer", formula: "(@scaling)d8", damageType: "thunder" }, { type: "remove" }] };

  it("accepts a willing-move declaration carried by an effect, or by a mark", () => {
    expect(validateEntry({ triggers: [good] })).toEqual([]);
    expect(validateEntry({ triggers: [{ ...good, fromMark: "invented-charge" }],
      effectEnds: { "mark:invented-charge": "casterTurnStart" } })).toEqual([]);
  });

  it("refuses a missing distance, another moment beside it, no via, a bad mark", () => {
    const { distance, ...without } = good;
    expect(validateEntry({ triggers: [without] }).join()).toMatch(/distance/);
    expect(validateEntry({ triggers: [{ ...good, on: ["movesWillingly", "startOfTurn"] }] }).join()).toMatch(/only moment/);
    expect(validateEntry({ triggers: [{ ...good, via: undefined }] }).join()).toMatch(/via/);
    expect(validateEntry({ triggers: [{ ...good, distance: { value: 0, units: "ft" } }] }).join()).toMatch(/distance/);
    expect(validateEntry({ triggers: [{ ...good, fromMark: "" }] }).join()).toMatch(/fromMark/);
    expect(validateEntry({ effectEnds: { "mark:Bad Name": "casterTurnStart" } }).join()).toMatch(/mark:<name>/);
    expect(validateEntry({ triggers: [{ on: "hit", do: [{ type: "mark", mark: "x", label: "Marque.X", ofItem: "yes" }] }] }).join()).toMatch(/ofItem/);
  });
});

describe("recipe moveDamage (the creator)", () => {
  it("builds the willing-move rule on the item's effect, or on a mark placed on a hit", () => {
    const plain = buildEntry([{ type: "moveDamage", values: { distance: 10, units: "ft", formula: "2d6", damageType: "fire" } }], { identifier: "invented" });
    expect(plain.errors).toEqual([]);
    expect(plain.entry.triggers).toEqual([{ on: ["movesWillingly"], via: "effect", distance: { value: 10, units: "ft" },
      do: [{ type: "damage", to: "bearer", formula: "2d6", damageType: "fire" }, { type: "remove" }] }]);
    const marked = buildEntry([{ type: "moveDamage", values: { distance: 1.5, units: "m", formula: "(@scaling)d8", damageType: "thunder", endsEffect: false, markOnHit: true } }], { identifier: "invented" });
    expect(marked.errors).toEqual([]);
    expect(marked.entry.triggers[0]).toMatchObject({ on: ["hit"], do: [{ type: "mark", ofItem: true }] });
    expect(marked.entry.triggers[1]).toMatchObject({ fromMark: "move-damage", distance: { value: 1.5, units: "m" } });
    expect(marked.entry.triggers[1].do.map(s => s.type)).toEqual(["damage"]);
    expect(marked.entry.effectEnds).toEqual({ "mark:move-damage": "casterTurnStart" });
  });
});

describe("shipped rule (Tasha's, values only)", () => {
  it("cites no activity or effect id, so any copy with the identifier is covered", () => {
    const entry = SHIPPED["booming-blade"];
    // Its validation with the real facts is the one of every shipped table (tests/content.test.mjs).
    expect(JSON.stringify(entry)).not.toMatch(/"[A-Za-z0-9]{16}"/);
    const move = entry.triggers.find(d => d.on === "movesWillingly");
    expect(move.distance).toEqual({ value: 5, units: "ft" });
    expect(move.do.map(s => s.type)).toEqual(["damage", "remove"]);
    expect(entry.effectEnds).toEqual({ "mark:booming-blade": "casterTurnStart" });
  });
});

/* -------------------------------------------- */
/*  Runtime: the move, the damage, the end      */
/* -------------------------------------------- */

const routes = new Map();
const inflict = vi.fn(async () => null);
const notice = vi.fn();
let declarations = [];
let measured = { value: 5, units: "ft" };
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (key, task) => task() }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k, notice: (...a) => notice(...a) }));
const announced = [];
vi.mock("../module/scripts/runtime/engine/triggers.mjs", () => ({ matching: () => declarations, announce: (m, c) => announced.push([m, c]) }));
vi.mock("../module/scripts/adapter/damage/retaliation.mjs", () => ({ inflict: (...a) => inflict(...a) }));
vi.mock("../module/scripts/adapter/health/death.mjs", () => ({ isDeadActor: () => false }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => FACTORS }));
vi.mock("../module/scripts/adapter/movement/willing-move.mjs", () => ({
  willingMoveOf: () => measured, recordedWillingMove: effect => effect.flags.willingMove ?? null
}));
const { registerWillingMove } = await import("../module/scripts/runtime/movement/willing-move.mjs");

function scene() {
  const effect = { id: "e1", flags: {}, deleted: false,
    getFlag(scope, key) { return this.flags[key]; },
    async setFlag(scope, key, value) { this.flags[key] = value; },
    async delete() { this.deleted = true; this.parent.effects.delete("e1"); } };
  const actor = { effects: new Map([["e1", effect]]) };
  effect.parent = actor;
  const token = { uuid: "Scene.s.Token.t", name: "Invented Target", actor };
  const docs = { "Effect.e1": effect, "Item.spell": { name: "Invented Charge" } };
  globalThis.fromUuid = async uuid => docs[uuid] ?? null;
  globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
  declarations = [{ via: "effect", effect: "Effect.e1", item: "Item.spell", name: "Invented Charge", identifier: "invented-charge",
    distance: { value: 5, units: "ft" },
    do: [{ type: "damage", to: "bearer", formula: "(@scaling)d8", damageType: "thunder" }, { type: "remove" }] }];
  return { effect, token };
}

describe("moveToken (runtime)", () => {
  beforeEach(() => {
    routes.clear(); inflict.mockClear(); notice.mockClear(); announced.length = 0;
    registerWillingMove();
  });

  it("a willing 5 ft: damage to the bearer, then the effect ends, with feedback for the table", async () => {
    const { effect, token } = scene();
    measured = { value: 5, units: "ft" };
    await routes.get("moveToken")(token, {}, {});
    expect(inflict).toHaveBeenCalledTimes(1);
    expect(inflict.mock.calls[0][0].step.formula).toBe("(@scaling)d8");
    expect(inflict.mock.calls[0][0].targetUuid).toBe(token.uuid);
    expect(effect.deleted).toBe(true);
    // Announced once, after the damage, with the item and the bearer (a neighbour's animation point).
    expect(announced).toHaveLength(1);
    expect(announced[0][0]).toBe("movesWillingly");
    expect(announced[0][1]).toMatchObject({ item: "Item.spell", identifier: "invented-charge", targetToken: token, damageTypes: ["thunder"] });
    expect(notice).toHaveBeenCalledWith(token, expect.objectContaining({ key: "DeplacementVolontaire" }), "ended",
      expect.objectContaining({ all: true, action: "willingMove" }));
  });

  it("pushed (nothing willing): nothing, nothing recorded", async () => {
    const { effect, token } = scene();
    measured = { value: 0, units: "ft" };
    await routes.get("moveToken")(token, {}, {});
    expect(inflict).not.toHaveBeenCalled();
    expect(effect.deleted).toBe(false);
    expect(effect.flags.willingMove).toBeUndefined();
    expect(announced).toHaveLength(0);
  });

  it("two short willing moves: recorded, then it goes off on the second", async () => {
    const { effect, token } = scene();
    measured = { value: 0.75, units: "m" };   // a gridless half step in a scene in metres
    await routes.get("moveToken")(token, {}, {});
    expect(inflict).not.toHaveBeenCalled();
    expect(effect.flags.willingMove.value).toBeCloseTo(2.5);
    await routes.get("moveToken")(token, {}, {});
    expect(inflict).toHaveBeenCalledTimes(1);
    expect(effect.deleted).toBe(true);
  });
});
