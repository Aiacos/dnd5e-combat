/**
 * Rolls spec (prive/specs/ROLLS.md) ROL-80, ROL-94, ROL-95, ROL-106: what follows a check rolled freely from a sheet, and an Initiative
 * card, in runtime/rolls/roll-bonus.mjs. The router is mocked (the handlers are called as dnd5e's `dnd5e.rollSkill` hook and the
 * `createChatMessage` hook would call them); every offer of adapter/characters/inspiration.mjs, the Heroic Inspiration's pending answer
 * (`heroicAfter`) and the questions (`askChoice`) are mocked and record the order in which they are reached.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = new Map();
const calls = [];
const state = { heroic: null, others: false, bonus: 0, choice: null };

vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, say: async () => {}, locEsc: k => k, logQuiet: () => {} }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (key, fn) => fn() }));
vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ sideOf: () => ({}) }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({
  contentOf: item => ({ entry: item?.rule ?? null }), identifierOf: item => ({ id: item?.id ?? null })
}));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({
  askChoice: async (actor, question) => { calls.push(["ask", question.options.map(o => o.id)]); return state.choice; }
}));
vi.mock("../module/scripts/runtime/rolls/heroic.mjs", () => ({
  heroicAfter: key => { calls.push(["heroic"]); return state.heroic; }
}));
vi.mock("../module/scripts/adapter/characters/inspiration.mjs", () => ({
  keptD20: () => 7,
  offerRollBonus: async (actor, context) => { calls.push(["own", context.kind]); return state.bonus; },
  othersMayHelp: () => state.others,
  offerOthersRollBonus: async () => { calls.push(["others"]); return 0; },
  offerInspiration: async () => { calls.push(["bardic"]); return 0; }
}));

globalThis.CONFIG = { DND5E: { skills: { ath: { label: "Athletics" } }, abilities: {}, tools: {} } };
globalThis.game = { i18n: { localize: k => k, format: k => k }, combats: { contents: [] } };

const { registerRollBonus } = await import("../module/scripts/runtime/rolls/roll-bonus.mjs");

beforeEach(() => {
  routes.clear();
  calls.length = 0;
  Object.assign(state, { heroic: null, others: false, bonus: 0, choice: null });
  registerRollBonus();
});

/** dnd5e's `dnd5e.rollSkill` for an Athletics check of this total, with a DC carried by the roll or not, rolled by its owner or not. */
const rollSkill = async ({ total=12, dc=null, owner=true, groupRoll=false }={}) => {
  const roll = { total, options: { ...(Number.isFinite(dc) ? { target: dc } : {}), ...(groupRoll ? { "dnd5e-combat": { groupRoll: true } } : {}) }, data: {} };
  const subject = { isOwner: owner, name: "Tester", system: { skills: { ath: { ability: "str" } } } };
  for ( const handler of routes.get("dnd5e.rollSkill") ) await handler([roll], { skill: "ath", subject });
};
const order = () => calls.map(c => c[0]);

describe("ROL-94 — after a free check: Heroic Inspiration first, then the roller's own features, others' features, Bardic Inspiration", () => {
  it("a failed check with a known DC, others able to help: heroic, own, others, bardic, in that order", async () => {
    state.others = true;
    await rollSkill({ total: 9, dc: 15 });
    expect(order()).toEqual(["heroic", "own", "others", "bardic"]);
  });

  it("the roller's own die waits for the Heroic Inspiration's answer before anything else is offered", async () => {
    let answer;
    state.heroic = new Promise(resolve => { answer = resolve; });
    const done = rollSkill({ total: 9, dc: 15 });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(order()).toEqual(["heroic"]);
    answer({ total: 16, kept: 14 });
    await done;
    expect(order()).toEqual(["heroic", "own", "bardic"]);
  });
});

describe("ROL-80 — for another creature's check, a helping feature is offered only when the DC is known and the roll fails", () => {
  it("DC known and failed: others are asked", async () => {
    state.others = true;
    await rollSkill({ total: 9, dc: 15 });
    expect(order()).toContain("others");
  });

  it("opposite: no DC known, or a success, or the roller's own die already added: others are not asked", async () => {
    state.others = true;
    await rollSkill({ total: 9 });
    expect(order()).not.toContain("others");
    calls.length = 0;
    await rollSkill({ total: 18, dc: 15 });
    expect(order()).not.toContain("others");
    calls.length = 0;
    state.bonus = 3;
    await rollSkill({ total: 9, dc: 15 });
    expect(order()).not.toContain("others");
  });
});

describe("ROL-95 — the offers follow on the client that rolled; a roll from a group roll request is not offered there twice", () => {
  it("a check rolled by this client's own creature: the offers follow here", async () => {
    await rollSkill();
    expect(order()).toEqual(["heroic", "own", "bardic"]);
  });

  it("opposite: a check of a creature this client does not own is left to the client that rolled it; a group roll line is left to the request", async () => {
    await rollSkill({ owner: false });
    expect(order()).toEqual([]);
    await rollSkill({ groupRoll: true });
    expect(order()).toEqual([]);
  });
});

describe("ROL-106 — Hypervigilance: not offered when Heroic Inspiration already rerolled that Initiative; « Keep » is the first option", () => {
  const card = () => {
    const combatant = { id: "c1", tokenId: "t1", initiative: 8, name: "Survivor",
      actor: { uuid: "Actor.a", items: [{ id: "survivor", name: "Survivor", rule: { rerollInitiative: { atMost: 9 } } }] }, parent: { combatants: { contents: [] } } };
    game.combats = { contents: [{ combatants: [combatant] }] };
    return { id: "m1", speaker: { token: "t1" }, getFlag: (scope, key) => (scope === "core") && (key === "initiativeRoll"),
      rolls: [{ total: 8, dice: [{ faces: 20, number: 1, modifiers: [], options: {}, results: [{ result: 6, active: true }] }] }] };
  };
  const play = async message => { for ( const handler of routes.get("createChatMessage") ) await handler(message); };

  it("a d20 of 9 or less that Heroic Inspiration did not reroll: the question, « Keep » first", async () => {
    await play(card());
    const ask = calls.find(c => c[0] === "ask");
    expect(ask?.[1]).toEqual(["keep", "reroll"]);
  });

  it("opposite: the Heroic Inspiration rerolled it — no Hypervigilance question", async () => {
    state.heroic = { total: 15, delta: 7 };
    await play(card());
    expect(calls.some(c => c[0] === "ask")).toBe(false);
  });
});
