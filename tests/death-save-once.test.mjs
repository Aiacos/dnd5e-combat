/**
 * One Death Saving Throw per turn. The engine waits for a player, then rolls itself; the player's roll window may still be open, and the
 * sheet has its own button: the turn of the save is written with its result, and a second roll in the same turn stops before its die.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { deathSaveRolledThisTurn, deathSaveTurn, needsDeathSave } from "../module/scripts/core/health/death.mjs";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", async orig => ({ ...(await orig()), route: (hook, handler, options) => routes.set(hook, { handler, options }) }));
const askAnyway = vi.fn(async () => false);
vi.mock("../module/scripts/runtime/turn/turn.mjs", async orig => ({ ...(await orig()), askAnyway: (...args) => askAnyway(...args) }));

const FLAG = "flags.dnd5e-combat.deathSaveTurn";
let death;
beforeAll(async () => {
  globalThis.CONFIG = { queries: {} };
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { registerDeath } = await import("../module/scripts/runtime/health/death.mjs");
  death = await import("../module/scripts/adapter/health/death.mjs");
  registerDeath();
}, 60000);
afterAll(() => { for ( const key of ["game", "ui"] ) delete globalThis[key]; });

/** A dying character, second of three in the turn order. */
function dying({ hp=0 }={}) {
  const flags = {};
  return { name: "Fighter", type: "character", statuses: new Set(["unconscious"]), flags, rollDeathSave: vi.fn(),
    system: { attributes: { hp: { value: hp }, death: { success: 0, failure: 0 } } }, getFlag: (scope, key) => flags[`flags.${scope}.${key}`] };
}

/** The fight, at the given place of the turn order; `actor` null: the creature is not in it. */
function fight(actor, { round=1, turn=1, started=true, isGM=false }={}) {
  const turns = [{ id: "a" }, { id: "b", actor }, { id: "c" }];
  globalThis.game = { user: { isGM }, i18n: { localize: key => key, format: key => key }, combat: { id: "fight", started, round, turn, turns, combatant: turns[turn],
    getCombatantsByActor: wanted => turns.filter(c => c.actor && (c.actor === wanted)), getFlag: () => null } };
  globalThis.ui = { notifications: { warn: vi.fn() } };
}

/** The save is rolled: what dnd5e would write is written. */
function roll(actor, outcome=null) {
  const updates = { "system.attributes.death.failure": 1 };
  if ( routes.get("dnd5e.rollDeathSaveV2").handler([], { outcome, updates, subject: actor }) !== false ) Object.assign(actor.flags, updates);
  return updates;
}
const before = config => routes.get("dnd5e.preRollDeathSaveV2").handler(config, {}, {});
const answered = (config, rolls=[{}]) => routes.get("dnd5e.postDeathSaveRollConfiguration").handler(rolls, config, {}, {});

describe("one Death Saving Throw per turn: the rule", () => {
  it("made in this turn, and only in a fight", () => {
    expect(deathSaveRolledThisTurn({ turn: "f.2.1", last: "f.2.1" })).toBe(true);
    expect(deathSaveRolledThisTurn({ turn: "f.3.1", last: "f.2.1" })).toBe(false);
    expect(deathSaveRolledThisTurn({ turn: "f.2.1", last: null })).toBe(false);
    expect(deathSaveRolledThisTurn({ turn: null, last: null })).toBe(false);
  });

  it("belongs to the creature's own turn, the last one it had once that turn is passed", () => {
    expect(deathSaveTurn({ round: 2, turn: 1, own: 1 })).toEqual({ round: 2, turn: 1 });
    expect(deathSaveTurn({ round: 2, turn: 2, own: 1 })).toEqual({ round: 2, turn: 1 });
    expect(deathSaveTurn({ round: 3, turn: 0, own: 1 })).toEqual({ round: 2, turn: 1 });
  });

  it("once made, no save is due", () => {
    const state = { hp: 0, saves: true, statuses: ["unconscious"] };
    expect(needsDeathSave(state)).toBe(true);
    expect(needsDeathSave({ ...state, rolled: true })).toBe(false);
  });
});

describe("one Death Saving Throw per turn: at the table", () => {
  beforeEach(() => askAnyway.mockClear());

  it("the turn goes out with the result", () => {
    const actor = dying();
    fight(actor);
    expect(roll(actor)[FLAG]).toBe("fight.1.1");
    expect(death.deathSaveDue(actor)).toBe(false);
  });

  it("nothing is noted outside a fight, for a creature that is not in it, or when the result is void", () => {
    const actor = dying();
    fight(actor, { started: false });
    expect(FLAG in roll(actor)).toBe(false);
    fight(null);
    expect(FLAG in roll(actor)).toBe(false);
    const healed = dying({ hp: 5 });
    fight(healed);
    expect(FLAG in roll(healed)).toBe(false);
  });

  it("a second roll stops before its window, and in a window that was already open; the player is told", () => {
    const actor = dying();
    fight(actor);
    expect(before({ subject: actor })).not.toBe(false);
    expect(answered({ subject: actor })).not.toBe(false);
    roll(actor);
    expect(routes.get("dnd5e.preRollDeathSaveV2").options.cancellable).toBe(true);
    expect(routes.get("dnd5e.postDeathSaveRollConfiguration").options.cancellable).toBe(true);
    expect(before({ subject: actor })).toBe(false);
    expect(answered({ subject: actor })).toBe(false);
    expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
    expect(askAnyway).not.toHaveBeenCalled();
  });

  it("a window that closes without a roll says nothing", () => {
    const actor = dying();
    fight(actor);
    roll(actor);
    expect(answered({ subject: actor }, [])).not.toBe(false);
    expect(ui.notifications.warn).not.toHaveBeenCalled();
  });

  it("answered after the turn was passed, it is still the save of that turn; the next turn has its own", () => {
    const actor = dying();
    fight(actor);
    roll(actor);
    fight(actor, { turn: 2 });
    expect(answered({ subject: actor })).toBe(false);
    fight(actor, { round: 2, turn: 0 });
    expect(answered({ subject: actor })).toBe(false);
    fight(actor, { round: 2, turn: 1 });
    expect(death.deathSaveDue(actor)).toBe(true);
    expect(before({ subject: actor })).not.toBe(false);
  });

  it("the GM is asked, and rolls again on purpose", async () => {
    const actor = dying();
    fight(actor, { isGM: true });
    roll(actor);
    expect(before({ subject: actor })).toBe(false);
    await vi.waitFor(() => expect(askAnyway).toHaveBeenCalledTimes(1));
    expect(actor.rollDeathSave).not.toHaveBeenCalled();
    askAnyway.mockResolvedValueOnce(true);
    expect(before({ subject: actor })).toBe(false);
    await vi.waitFor(() => expect(actor.rollDeathSave).toHaveBeenCalledTimes(1));
    const [again] = actor.rollDeathSave.mock.calls[0];
    expect(before({ ...again, subject: actor })).not.toBe(false);
    expect(answered({ ...again, subject: actor })).not.toBe(false);
    expect(ui.notifications.warn).not.toHaveBeenCalled();
  });

  it("opposite: outside a fight nothing is refused", () => {
    const actor = dying();
    fight(actor);
    roll(actor);
    fight(actor, { started: false });
    expect(before({ subject: actor })).not.toBe(false);
    expect(answered({ subject: actor })).not.toBe(false);
  });
});
