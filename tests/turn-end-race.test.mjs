/**
 * Issue #531: a Reaction answered at once, at the end of an enemy's turn, reaches the GM before the budget of the turn that begins is written. Read
 * then, the old budget would be written over the new one: that use waits for the write, every other use is read at once.
 */
import { it, expect, vi } from "vitest";
import { freshBudget } from "../module/scripts/core/turn/turn.mjs";

vi.mock("../module/scripts/runtime/engine/reactions.mjs", () => ({ reactionsOf: () => [] }));
vi.mock("../module/scripts/runtime/rolls/resave-choice.mjs", () => ({ resaveChosen: () => null }));
vi.mock("../module/scripts/adapter/engine/reactions.mjs", () => ({ askReaction: async () => null }));
vi.mock("../module/scripts/adapter/movement/bodies.mjs", () => ({ isObjectToken: () => false }));
vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ areEnemies: () => true }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, logQuiet: () => {} }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({ combatantFor: () => null, freshBudgetFor: () => freshBudget(), readBudget: c => c.budget,
  turnKeyAt: (combat, at) => `c.${at.round}.${at.turn}`,
  writeBudget: async (c, budget) => { await new Promise(r => setTimeout(r, 20)); c.budget = budget; } }));

const { resetting } = await import("../module/scripts/runtime/turn/turn-reset.mjs");
const { resetBudget, turnEndSettled, paidAtTurnEnd } = await import("../module/scripts/runtime/turn/turn-end-reaction.mjs");

const prior = { round: 1, turn: 1, combatantId: "F" };
const message = flag => ({ getFlag: (_scope, key) => ((key === "atTurnEnd") ? flag : undefined) });
const moment = { turn: "c.1.1", mark: "c.1.1@F", stamp: null };

it("the use waits for the budget of the new turn, whose Reaction stays whole", async () => {
  const reactor = { budget: { ...freshBudget(), action: 0 } };   // its last turn's action, spent
  resetting(() => resetBudget(reactor, { combat: {}, prior, current: { round: 2, turn: 0, combatantId: "R" } }))();
  expect(reactor.budget.action).toBe(0);   // not written yet
  await turnEndSettled(message(moment));
  const before = reactor.budget;
  const after = paidAtTurnEnd(message(moment), before, { ...before, reaction: 0 });
  expect([after.action, after.reaction, after.former.reaction]).toEqual([1, 1, 0]);
});

it("opposite: any other use waits for nothing and pays as ever", () => {
  expect(turnEndSettled(message(undefined))).toBe(null);
  const after = { ...freshBudget(), reaction: 0 };
  expect(paidAtTurnEnd(message(undefined), freshBudget(), after)).toBe(after);
});
