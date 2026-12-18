/**
 * Vision spec (prive/specs/VISION.md) VIS-52: a Frightened creature has Disadvantage on its ability checks while the source of its
 * fear is in sight. runtime/effects/conditions.mjs handles dnd5e's `preRollAbilityCheckV2`; whether the source is seen
 * (adapter/effects/conditions.mjs `frightenedSourceSeen`: true, false, or null when it cannot be told) is mocked here.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k }));
vi.mock("../module/scripts/runtime/table/gm-alert.mjs", () => ({ alertGM: () => {} }));
vi.mock("../module/scripts/runtime/engine/reactions.mjs", () => ({ takeAttackMods: () => null }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (k, fn) => fn() }));
vi.mock("../module/scripts/adapter/engine/triggers.mjs", () => ({ declaredAttackBonuses: () => [] }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ readBudget: () => null, usageTokenOf: () => null }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({ tokenOnViewedScene: actor => actor?.token ?? null }));
let seen = null;
vi.mock("../module/scripts/adapter/effects/conditions.mjs", () => ({
  attackContext: () => null, registerTurnStatuses: () => {}, setStatus: async () => {}, TURN_STATUSES: {},
  frightenedSourceSeen: () => seen
}));

const { registerConditions } = await import("../module/scripts/runtime/effects/conditions.mjs");

beforeEach(() => {
  routes.clear();
  registerConditions();
});

/** dnd5e's ability check config for an actor with these statuses: a fresh roll config each time. */
const check = statuses => ({ subject: { name: "creature", statuses: new Set(statuses), token: {} }, rolls: [{ options: {} }] });
const roll = config => { for ( const handler of routes.get("dnd5e.preRollAbilityCheckV2") ) handler(config); return config.rolls[0].options; };

describe("VIS-52 — a Frightened creature has Disadvantage on ability checks while the source of its fear is in sight", () => {
  it("Frightened, the source in sight: the check is made with Disadvantage", () => {
    seen = true;
    expect(roll(check(["frightened"])).disadvantage).toBe(true);
  });

  it("Frightened, the source known and out of sight: no Disadvantage", () => {
    seen = false;
    expect(roll(check(["frightened"])).disadvantage).toBeUndefined();
  });

  it("Frightened, the source unknown or sight out of service: the condition applies (Disadvantage)", () => {
    seen = null;
    expect(roll(check(["frightened"])).disadvantage).toBe(true);
  });

  it("not Frightened: no Disadvantage, whatever is in sight", () => {
    seen = true;
    expect(roll(check(["prone"])).disadvantage).toBeUndefined();
  });
});
