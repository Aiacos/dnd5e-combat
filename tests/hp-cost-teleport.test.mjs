// #532, TRN-169…171 with §884: a teleportation given up costs no Hit Point. The real cost, watchdog, give-up and erase run here; the
// jump itself (runtime/movement/teleport.mjs) is stood in for: what it aims, and how it ends.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const MODULE = "dnd5e-combat";
const COST = 3;
const routes = {};
/** What the stand-in of the jump says: the aim in progress, the rule of the activity, how the jump ends. */
const jump = vi.hoisted(() => ({ aim: null, rule: { native: false }, end: null }));

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => { (routes[hook] ??= []).push(handler); } }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: vi.fn(), logQuiet: vi.fn(), loc: (key, data) => `${key} ${data?.name ?? ""}`.trim(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)), waitForDice: async () => {} }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: () => ({ entry: { hpCost: { formula: "3" } } }) }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ concentrationEffectOf: () => null }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ closedByTheDelay: () => false, localPrompts: () => [] }));
vi.mock("../module/scripts/adapter/table/vanilla-state.mjs", () => ({ isVanilla: () => false }));
vi.mock("../module/scripts/runtime/turn/legendary-refund.mjs", () => ({ refundLegendary: async () => { world.legendary++; } }));
vi.mock("../module/scripts/runtime/movement/teleport.mjs", () => ({ currentTeleport: () => jump.aim, selfTeleportOf: () => jump.rule,
  teleportSelf: () => new Promise(resolve => { jump.end = done => { jump.aim = null; resolve(done); }; }) }));

let world, givenUp, cost;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  for ( const hook of Object.keys(routes) ) delete routes[hook];
  const actor = { uuid: "Actor.balor", name: "Balor", system: { attributes: { hp: { value: 20, temp: 0 } } }, getActiveTokens: () => [{ object: {} }],
    applyDamage: async ([{ value }]) => { actor.system.attributes.hp.value -= value; } };
  const item = { name: "Costly Jump", uuid: "item", actor };
  world = { exists: true, costCards: 0, refunds: 0, legendary: 0, told: [], actor };
  world.activity = { id: "jump", uuid: "activity", type: "teleport", item, actor, getRollData: () => ({}), refund: async () => { world.refunds++; } };
  const flags = { hpCostHeld: true };
  world.card = { id: "card", type: "usage", isAuthor: true, timestamp: Date.now(), system: { deltas: {} }, rolls: [], author: { active: true },
    getFlag: (_scope, key) => flags[key], unsetFlag: async (_scope, key) => { delete flags[key]; },
    setFlag: async (_scope, key, value) => {
      flags[key] = value;
      for ( const handler of routes.updateChatMessage ?? [] ) handler(world.card, { flags: { [MODULE]: { [key]: value } } });
    },
    getAssociatedActivity: () => world.activity, getAssociatedItem: () => item, getAssociatedActor: () => actor, delete: async () => { world.exists = false; } };
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: class {} }, instances: new Map() },
    utils: { getProperty: (o, path) => path.split(".").reduce((v, k) => v?.[k], o), setProperty: () => {} } });
  vi.stubGlobal("game", { messages: { has: () => world.exists, get: id => ((id === "card") && world.exists) ? world.card : undefined, contents: [world.card] } });
  vi.stubGlobal("Hooks", { callAll: () => {} });
  vi.stubGlobal("fromUuidSync", () => actor);   // the cost is applied in the creature's turn (§892)
  vi.stubGlobal("ChatMessage", { implementation: { getSpeaker: () => ({}) } });
  vi.stubGlobal("Roll", class { evaluate() { this.total = COST; return Promise.resolve(this); } toMessage() { world.costCards++; return Promise.resolve({}); } });
  vi.stubGlobal("ui", { notifications: { info: text => world.told.push(text), warn: text => world.told.push(text) } });
  cost = await import("../module/scripts/runtime/health/hp-cost.mjs");
  cost.registerHpCost();
  givenUp = await import("../module/scripts/runtime/engine/given-up.mjs");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const lost = () => 20 - world.actor.system.attributes.hp.value;
const state = () => ({ exists: world.exists, lost: lost(), costCards: world.costCards, refunds: world.refunds, legendary: world.legendary });
const NOTHING_SPENT = { exists: false, lost: 0, costCards: 0, refunds: 1, legendary: 1 };
const PAID = { exists: true, lost: COST, costCards: 1, refunds: 0, legendary: 0 };

/** The use is paid and its jump aimed for `seconds`, as ui/pointer-offers.mjs does; then it ends. */
async function play({ type="teleport", aim, seconds=30, done=false }) {
  world.activity.type = type;
  jump.aim = aim;
  for ( const handler of routes["dnd5e.postUseActivity"] ) handler(world.activity, {}, { message: world.card });
  const played = givenUp.teleportOrGiveUp(world.activity, world.card);
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  const aimed = state();
  jump.end(done);
  await vi.advanceTimersByTimeAsync(20000);
  await played;
  return aimed;
}
const AIMING = { exists: true, lost: 0, costCards: 0, refunds: 0, legendary: 0 };

describe("a teleportation with a cost in Hit Points (#532, §884)", () => {
  it("aimed 30 seconds, then given up: nothing taken, all given back, the legendary action too", async () => {
    jump.rule = { native: false };
    expect(await play({ aim: { token: { actor: world.actor } } })).toEqual(AIMING);
    expect(state()).toEqual(NOTHING_SPENT);
    expect(world.told).toEqual(["Annulation.Faite Costly Jump"]);
  });

  it("another creature sent in its place (Balor), aimed 30 seconds, then given up: nothing taken either", async () => {
    jump.rule = { native: false, mover: {} };
    expect(await play({ aim: { token: { actor: { uuid: "Actor.vrock" } }, user: world.actor } })).toEqual(AIMING);
    expect(state()).toEqual(NOTHING_SPENT);
  });

  it("a save that follows the arrival (Fey Step), its jump given up: nothing taken", async () => {
    jump.rule = { native: false, targets: {} };
    await play({ type: "save", aim: { token: { actor: world.actor } } });
    expect(state()).toEqual(NOTHING_SPENT);
  });

  it("opposite: arrived, the cost is paid once and nothing is given back", async () => {
    jump.rule = { native: false };
    expect(await play({ aim: { token: { actor: world.actor } }, done: true })).toEqual(AIMING);
    expect(state()).toEqual(PAID);
  });

  it("opposite: the aim of somebody else holds nothing back", async () => {
    jump.rule = { native: false };
    expect(await play({ aim: { token: { actor: { uuid: "Actor.other" } }, user: { uuid: "Actor.other" } } })).toEqual(PAID);
    jump.aim = null;
  });
});
