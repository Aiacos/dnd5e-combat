/**
 * A turn passed over at once (piloted object, defeated NPC), the last of the round: the budget it gives back is a write on a combatant,
 * which Foundry sends with the turn of that moment and puts back when it returns. The next round must not lose its turn to it.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(), route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", async original => ({ ...await original(), log: () => {}, loc: key => key, notice: () => {} }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", async original => ({ ...await original(), isPilotedCombatant: c => !!c?.piloted }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", async original => ({ ...await original(), freshBudgetFor: () => ({ reaction: 1 }), writeBudget: (c, budget) => c.write(budget) }));

const names = ["CONFIG", "game", "Hooks", "foundry", "canvas"];
const kept = Object.fromEntries(names.map(k => [k, globalThis[k]]));
globalThis.CONFIG = { queries: {}, DND5E: {}, specialStatusEffects: { DEFEATED: "dead" } };
globalThis.Hooks = { on() {}, once() {}, callAll() {}, call: () => true };
globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
globalThis.canvas = {};
globalThis.game = { settings: { get: () => true, register() {} }, modules: { get: () => null }, user: { isGM: true }, users: {}, i18n: { lang: "en", localize: k => k } };
afterAll(() => { for ( const k of names ) { if ( kept[k] === undefined ) delete globalThis[k]; else globalThis[k] = kept[k]; } });

const { registerTurn } = await import("../module/scripts/runtime/turn/turn.mjs");
const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");
const { registerSkipDefeated } = await import("../module/scripts/runtime/turn/skip-defeated.mjs");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A fight of three whose last is `last`, every change of turn told to the listeners as Foundry does; a write returns 20 ms later, `changes` or not. */
function fight(last, changes=true) {
  const actor = () => ({ type: "npc", statuses: new Set(), system: { attributes: { hp: { value: 5 } } }, getFlag: () => undefined });
  const combat = { started: true, round: 1, turn: 1, seen: [], get combatant() { return this.turns[this.turn]; } };
  const go = async (round, turn) => {
    const prior = { round: combat.round, turn: combat.turn, combatantId: combat.combatant.id };
    await wait(5);
    Object.assign(combat, { round, turn });
    combat.seen.push(`${round}:${combat.combatant.id}`);
    const current = { round, turn, combatantId: combat.combatant.id };
    for ( const r of routes.filter(r => r.hook === "combatTurnChange") ) r.handler(combat, prior, current);
  };
  combat.update = ({ round, turn }) => go(round, turn);
  combat.nextTurn = () => ((combat.turn < 2) ? go(combat.round, combat.turn + 1) : go(combat.round + 1, 0));
  combat.turns = [{ id: "a" }, { id: "b" }, last].map(c => ({ actor: actor(), flags: {}, getFlag: () => undefined, ...c, async write(budget) {
    const turn = combat.turn;   // `operation.combatTurn`
    await wait(20);
    this.budget = budget;
    if ( changes && (combat.turn !== turn) ) { combat.turn = turn; combat.seen.push(`back to ${combat.combatant.id}`); }
  } }));
  combat.combatants = { get: id => combat.turns.find(c => c.id === id), map: fn => combat.turns.map(fn) };
  return combat;
}

describe.each([
  ["a piloted object", { id: "sphere", piloted: true }],
  ["a defeated NPC", { id: "dead", defeated: true }]
])("the turn of %s, last of the round, is passed over", (_what, last) => {
  beforeEach(() => { routes.length = 0; });
  it.each([["listeners in one order", false], ["in the other", true]])("the next round begins and stays, its budget given back (%s)", async (_order, reverse) => {
    const all = [registerTurn, registerPilot, registerSkipDefeated];
    for ( const register of reverse ? all.toReversed() : all ) register();
    const combat = fight(last);
    await combat.nextTurn();
    await wait(90);
    expect(combat.seen).toEqual([`1:${last.id}`, "2:a"]);
    expect(combat.turns[2].budget).toMatchObject({ reaction: 1 });
  });
  it("opposite: the turn moved by hand during the wait, it is not moved again", async () => {
    for ( const register of [registerTurn, registerPilot, registerSkipDefeated] ) register();
    const combat = fight(last, false);
    await combat.nextTurn();
    combat.turn = 1;
    await wait(90);
    expect(combat.seen.filter(s => s.startsWith("2:"))).toEqual([]);
  });
});
