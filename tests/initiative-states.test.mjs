/**
 * Audit §821 (EFF-07, EFF-48, ROL-20): the Initiative of a Hidden and of a Frightened creature, set on dnd5e's configuration
 * (`dnd5e.preConfigureInitiative`), from which every Initiative roll is built (not dnd5e's fixed score). Whether the source of the fear is in sight
 * (`frightenedSourceSeen`) is mocked; the Hidden effect is read for real. Played by the scenario `initiative-hidden-frightened`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const MODULE_ID = "dnd5e-combat";
const routes = new Map();
let seen = null, rules = "2024", surprise = false;
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k }));
vi.mock("../module/scripts/runtime/table/gm-alert.mjs", () => ({ alertGM: () => {} }));
vi.mock("../module/scripts/runtime/engine/reactions.mjs", () => ({ takeAttackMods: () => null }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (k, fn) => fn() }));
vi.mock("../module/scripts/adapter/engine/triggers.mjs", () => ({ declaredAttackBonuses: () => [] }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ knownTo: () => false }));
vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ areEnemies: () => true }));
vi.mock("../module/scripts/adapter/settings.mjs", () => ({ settingCached: () => rules }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ readBudget: () => null, usageTokenOf: () => null }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}) }));
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({ tokenOnViewedScene: () => null }));
vi.mock("../module/scripts/adapter/effects/conditions.mjs", () => ({
  attackContext: () => null, registerTurnStatuses: () => {}, setStatus: async () => {}, TURN_STATUSES: {}, frightenedSourceSeen: () => seen
}));
globalThis.game = { settings: { register: () => {}, get: () => surprise }, combat: null };
globalThis.canvas = { scene: null };
globalThis.CONFIG = { queries: {} };

const { registerConditions } = await import("../module/scripts/runtime/effects/conditions.mjs");
const { registerKnockout } = await import("../module/scripts/runtime/health/knockout.mjs");

beforeEach(() => {
  routes.clear();
  [seen, rules, surprise] = [null, "2024", false];
  registerConditions();
  registerKnockout();
});

const hidden = (disabled=false) => ({ disabled, getFlag: (scope, key) => ((scope === MODULE_ID) && (key === "hidden") ? { dc: 15 } : undefined) });
const creature = ({ statuses=[], effects=[] }={}) => ({ documentName: "Actor", name: "creature", statuses: new Set(statuses), effects });
/** The roll options once every listener has passed; `options` is what dnd5e puts there. */
const initiative = (actor, options={}) => {
  const config = { options: { advantage: false, disadvantage: false, ...options } };
  for ( const handler of routes.get("dnd5e.preConfigureInitiative") ) handler(actor, config);
  return [config.options.advantage, config.options.disadvantage];
};

describe("Initiative of a Hidden creature", () => {
  it("Advantage, the surprise setting off or not", () => {
    expect(initiative(creature({ effects: [hidden()] }))).toEqual([true, false]);
    surprise = true;
    expect(initiative(creature({ effects: [hidden()] }))).toEqual([true, false]);
  });
  it("opposite: not hidden, the effect disabled, stealth left to the GM", () => {
    expect(initiative(creature())).toEqual([false, false]);
    expect(initiative(creature({ effects: [hidden(true)] }))).toEqual([false, false]);
    rules = "off";
    expect(initiative(creature({ effects: [hidden()] }))).toEqual([false, false]);
  });
  it("the Disadvantage dnd5e already gives (Surprised) stays beside it: they cancel out", () => {
    expect(initiative(creature({ effects: [hidden()] }), { disadvantage: true })).toEqual([true, true]);
  });
  it("a mode forced in the window of a requested roll is kept", () => {
    expect(initiative(creature({ effects: [hidden()] }), { disadvantage: true, [MODULE_ID]: { forcedMode: true } })).toEqual([false, true]);
  });
});

describe("Initiative of a Frightened creature", () => {
  const afraid = () => creature({ statuses: ["frightened"] });
  it("Disadvantage while the source is in sight, or unknown; none out of its sight, none without the condition", () => {
    seen = true;
    expect(initiative(afraid())).toEqual([false, true]);
    expect(initiative(creature({ statuses: ["prone"] }))).toEqual([false, false]);
    seen = null;
    expect(initiative(afraid())).toEqual([false, true]);
    seen = false;
    expect(initiative(afraid())).toEqual([false, false]);
  });
  it("Hidden and Frightened: they cancel out", () => {
    seen = true;
    expect(initiative(creature({ statuses: ["frightened"], effects: [hidden()] }))).toEqual([true, true]);
  });
});
