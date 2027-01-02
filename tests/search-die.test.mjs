/**
 * VIS-177 to VIS-182: a die added to a search. The pure rules (core/vision/search-die.mjs), what they do to an evaluated d20 roll
 * (adapter/vision/search-die.mjs `changeRoll`) and the course of a choice (runtime/vision/search-die.mjs), with the sheet's readers, the
 * window and dnd5e's roll faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = {};
const said = [], windows = [], spent = [], posted = [], asked = [];
vi.mock("../module/scripts/adapter/characters/inspiration.mjs", () => ({
  inspirationOf: a => a.inspired ?? null, usesLeftFor: a => a?.left ?? 0, rollFormulaOf: a => a?.formula ?? null,
  reactionLeft: () => state.reaction, wearsEffect: () => true, spendReaction: async () => { spent.push("reaction"); }, destroyWhenSpent: async () => {}
}));
vi.mock("../module/scripts/adapter/rolls/skill-aid.mjs", () => ({ aidsFor: () => state.aids, guidanceSpellOf: () => ({ name: "Guidance" }), isGuided: (a, skill) => state.guided === skill }));
vi.mock("../module/scripts/adapter/rolls/heroic.mjs", () => ({ hasHeroic: a => a.heroic, heroicMode: () => state.heroicMode, spendHeroic: async a => { spent.push("heroic"); a.heroic = false; return true; } }));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({ contentOf: item => ({ entry: item.rule ? { rollBonus: item.rule } : null }) }));
vi.mock("../module/scripts/adapter/engine/triggers.mjs", () => ({ wornOrNotEquipment: item => item.worn !== false }));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({ handleChoiceQuery: async p => { windows.push(p); return state.answer ? { id: state.answer } : null; } }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ rollerFor: () => state.roller }));
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ answerWaitMs: s => s * 1000, combatWindowSeconds: () => 10, windowsUnlimited: () => false }));
vi.mock("../module/scripts/adapter/table/player-wait.mjs", () => ({ queryPlayer: async (...args) => state.query(...args), waitLabel: k => k }));
vi.mock("../module/scripts/runtime/rolls/skill-aid.mjs", () => ({ requestSkillAid: async r => { asked.push(r); return state.granted; } }));
vi.mock("../module/scripts/runtime/shared.mjs", () => {
  const loc = (k, d) => (d ? `${k} ${JSON.stringify(d)}` : k);
  return { loc, locEsc: loc, esc: s => s, log: () => {}, logQuiet: () => {}, notice: (t, text) => said.push(text), say: async (s, line) => { said.push(line); }, tokenOfActor: () => ({}) };
});

const { searchKindOf, changedD20, cleanSearchDie } = await import("../module/scripts/core/vision/search-die.mjs");
const { changeRoll, searchDiceOf } = await import("../module/scripts/adapter/vision/search-die.mjs");
const { askSearchDie, rollSearchCheck, searchDieApi } = await import("../module/scripts/runtime/vision/search-die.mjs");

let actor;
const item = (id, rule, { formula="1d10", left=1, worn=true, activation=null }={}) => ({ id, name: id, rule: { activity: "a", ...rule }, worn,
  system: { uses: {}, activities: new Map([["a", { left, formula, activation: { type: activation }, use: async () => { spent.push(id); return {}; } }]]) } });
const d20 = (faces, { modifiers=[], kept=0, bonus=5, advantageMode=0 }={}) => {
  const results = faces.map((result, i) => ({ result, active: i === kept, ...(i === kept ? {} : { discarded: true }) }));
  return { dice: [{ faces: 20, modifiers, options: { advantageMode }, results }], _total: faces[kept] + bonus, get total() { return this._total; }, data: { abilityId: "wis" } };
};
beforeEach(() => {
  for ( const a of [said, windows, spent, posted, asked] ) a.length = 0;
  Object.assign(state, { reaction: true, aids: [], guided: null, heroicMode: "on", answer: null, roller: "p1", granted: true, next: 6, roll: d20([8]), query: async () => { throw new Error("no answer"); } });
  globalThis.game = { user: { id: "p1", isGM: false }, users: { get: id => ({ id }) }, i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` } };
  globalThis.CONFIG = { DND5E: { skills: { prc: { label: "Perception" } }, abilities: { wis: { label: "Wisdom" } } }, queries: {} };
  globalThis.Roll = class { constructor(f) { this.f = f; } async evaluate(o) { expect(o).toEqual({ allowInteractive: false }); this.total = state.next; return this; } static replaceFormulaData(f) { return f; } };
  globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
  actor = { uuid: "Actor.a", name: "Hero", isOwner: true, items: [], getRollData: () => ({}), system: { skills: { prc: { ability: "wis" } } },
    rollSkill: vi.fn(async (config, dialog, message) => { state.config = config; state.message = message; return [state.roll]; }) };
  globalThis.fromUuid = async () => actor;
  state.roll.constructor = { toMessage: async (rolls, data, options) => { posted.push({ data, options, total: rolls[0].total }); } };
});
const bardic = () => ({ formula: "1d8", effect: { delete: async () => { spent.push("inspiration"); actor.inspired = null; } } });

describe("VIS-178: what can be spent on a search", () => {
  it("an added die, a luck reroll, a fixed d20; judged on Perception alone", () => {
    expect(searchKindOf({ on: ["check"] })).toBe("die");
    expect(searchKindOf({ on: ["check"], luck: true })).toBe("reroll");
    expect(searchKindOf({ on: ["check"], reroll: { sets: 20 } })).toBe("set");
    expect(searchKindOf({ on: ["check"], skills: ["prc", "ste"] })).toBe("die");
    expect(searchKindOf({ on: ["check"], abilities: ["wis"] }, { ability: "wis" })).toBe("die");
  });
  it("not: another kind of roll, other skills only, an answer to a die seen or to a known failure", () => {
    for ( const rule of [null, { on: ["save"] }, { on: ["check"], skills: ["his", "inv", "ins"] }, { on: ["check"], reroll: { natural: 1 } }, { on: ["check"], reroll: {} },
      { on: ["check"], reroll: { advantage: true } }, { on: ["check"], succeed: true }, { on: ["check"], abilities: ["int"] } ] ) expect(searchKindOf(rule, { ability: "wis" })).toBeNull();
  });
  it("the list: Bardic Inspiration, Guidance of its own or an ally's, Heroic Inspiration, items with a use left and worn", () => {
    const aid = (id, self) => ({ kind: "guidance", self, helper: {}, token: { id, name: id } });
    Object.assign(actor, { inspired: bardic(), heroic: true, items: [item("luck", { on: ["check"] }), item("empty", { on: ["check"] }, { left: 0 }), item("ring", { on: ["check"] }, { worn: false })] });
    state.aids = [aid("me", true), aid("cleric", false), { kind: "help" }];
    expect(searchDiceOf(actor).map(o => [o.id, o.kind])).toEqual([["inspiration", "die"], ["guidance.me", "die"], ["guidance.cleric", "die"], ["heroic", "reroll"], ["item.luck", "die"]]);
    state.guided = "arc";   // already running on a skill a search may roll: not offered a second time
    expect(searchDiceOf(actor).some(o => o.id.startsWith("guidance"))).toBe(false);
  });
  it("a Reaction already spent: not offered", () => {
    actor.items = [item("cause", { on: ["check"] }, { activation: "reaction" })];
    expect(searchDiceOf(actor)).toHaveLength(1);
    state.reaction = false;
    expect(searchDiceOf(actor)).toEqual([]);
  });
});

describe("VIS-179: rerolls and fixed d20s", () => {
  it("one die rolled again, the better result kept", () => {
    expect(changedD20({ values: [4], mode: null }, "reroll", 15)).toEqual({ values: [15], kept: 15, delta: 11 });
    expect(changedD20({ values: [12], mode: null }, "reroll", 3)).toEqual({ values: [12], kept: 12, delta: 0 });
    expect(changedD20({ values: [4, 9], mode: "advantage" }, "reroll", 15)).toMatchObject({ kept: 15, delta: 6 });
    expect(changedD20({ values: [4, 9], mode: "disadvantage" }, "reroll", 15)).toMatchObject({ kept: 9, delta: 5 });
    expect(changedD20({ values: [4, 9], mode: "disadvantage" }, "set", 20)).toEqual({ values: [20, 20], kept: 20, delta: 16 });
  });
  it("the roll itself: the old die struck out in place, the total follows", () => {
    const roll = d20([4, 9], { advantageMode: -1 });
    expect(changeRoll(roll, "reroll", 15)).toBe(5);
    expect(roll.total).toBe(14);
    expect(roll.dice[0].results).toEqual([{ result: 15, active: false, discarded: true }, { result: 4, active: false, discarded: false, rerolled: true }, { result: 9, active: true, discarded: false }]);
  });
  it("a worse reroll changes nothing; a die the roll bounds stays bounded", () => {
    const low = d20([12]);
    expect([changeRoll(low, "reroll", 3), low.total, low.dice[0].results.length]).toEqual([0, 17, 1]);
    const reliable = d20([3], { modifiers: ["min10"] });
    Object.assign(reliable.dice[0].results[0], { count: 10, rerolled: true });
    reliable._total = 15;
    expect([changeRoll(reliable, "reroll", 2), changeRoll(reliable, "reroll", 14), reliable.total]).toEqual([0, 4, 19]);
  });
  it("what comes back from another client is reduced to what is expected", () => {
    expect(cleanSearchDie({ kind: "die", label: "X", formula: "1d4", total: 3, extra: 1 })).toEqual({ kind: "die", label: "X", formula: "1d4", total: 3 });
    for ( const bad of [null, {}, { kind: "other", total: 3 }, { kind: "die", total: -2 }, { kind: "die", total: "x" }] ) expect(cleanSearchDie(bad)).toBeNull();
  });
});

describe("VIS-177, VIS-180, VIS-181: the window and what is spent", () => {
  it("nothing to spend: no window", async () => {
    expect(await askSearchDie(actor)).toBeNull();
    expect(windows).toEqual([]);
  });
  it("Heroic Inspiration alone, with this player's setting on « never »: no window", async () => {
    actor.heroic = true; state.heroicMode = "off";
    expect(await askSearchDie(actor)).toBeNull();
    expect(windows).toEqual([]);
  });
  it("api.searchDie.available: the same list as the window; from a GM's client, « maybe » for a character a player plays", () => {
    expect(searchDieApi.available(actor)).toBe(false);
    actor.heroic = true;
    expect(searchDieApi.available(actor)).toBe(true);
    state.heroicMode = "off";
    expect(searchDieApi.available(actor)).toBe(false);
    game.user = { id: "gm", isGM: true };   // the GM's own « never » says nothing of the player's
    expect(searchDieApi.available(actor)).toBe(true);
    state.roller = null;   // nobody plays it: the window would open here
    expect(searchDieApi.available(actor)).toBe(false);
    actor.inspired = bardic();
    expect(searchDieApi.available(actor)).toBe(true);
  });
  it("« without » first, no skill named; refused or closed: nothing spent", async () => {
    actor.inspired = bardic();
    for ( const answer of ["no", null] ) { state.answer = answer; expect(await askSearchDie(actor)).toBeNull(); }
    expect(windows).toHaveLength(2);
    expect(windows[0].options.map(o => o.id)).toEqual(["no", "inspiration"]);
    expect(JSON.stringify(windows[0])).not.toMatch(/Perception|Investigation|Arcana/);
    expect([spent, said]).toEqual([[], []]);
  });
  it("chosen: the die leaves, is rolled once, and the table is not told its result", async () => {
    actor.inspired = bardic(); state.answer = "inspiration"; state.next = 7;
    expect(await askSearchDie(actor)).toEqual({ kind: "die", label: "DND5ECOMBAT.Inspiration.Nom", formula: "1d8", total: 7 });
    expect(spent).toEqual(["inspiration"]);
    expect(said).toHaveLength(2);
    expect(JSON.stringify(said)).not.toMatch(/7|Perception/);
  });
  it("an ally's Guidance: asked for a search; refused, a search without a die", async () => {
    state.aids = [{ kind: "guidance", self: false, helper: { uuid: "h" }, tester: {}, token: { id: "c", name: "C" } }];
    state.answer = "guidance.c";
    expect(await askSearchDie(actor)).toMatchObject({ kind: "die", formula: "1d4", total: 6 });
    state.granted = false;
    expect(await askSearchDie(actor)).toBeNull();
    expect(asked[0]).toMatchObject({ kind: "guidance", search: true });
  });
  it("spent elsewhere while the window was open: nothing", async () => {
    actor.inspired = bardic(); state.answer = "inspiration";
    windows.push = function(p) { actor.inspired = null; return Array.prototype.push.call(this, p); };
    try { expect(await askSearchDie(actor)).toBeNull(); } finally { delete windows.push; }
    expect(spent).toEqual([]);
  });
  it("a GM's client asks the character's player; no answer spends nothing, and the GM is not asked instead", async () => {
    actor.inspired = bardic(); game.user = { id: "gm", isGM: true };
    expect(await askSearchDie(actor)).toBeNull();
    state.query = async () => ({ id: "inspiration" });
    expect(await askSearchDie(actor)).toMatchObject({ total: 6 });
    expect(windows).toEqual([]);
  });
});

describe("VIS-179, VIS-180: one hidden roll with what was chosen", () => {
  const die = { kind: "die", label: "Bardic [x]", formula: "1d8", total: 6 };
  it("the die is a fixed part of the roll; the card is blind, the GMs' line has before and after", async () => {
    state.roll._total = 19;
    expect(await rollSearchCheck(actor, "prc", die, { card: true, parts: ["1d4"] })).toMatchObject({ total: 19, before: 13 });
    expect(state.config.rolls[0]).toEqual({ parts: ["1d4", "6[Bardic x]"], options: { "dnd5e-combat": { hidden: true } } });
    expect(state.message).toEqual({ create: false });
    expect(posted).toHaveLength(1);
    expect(posted[0].options).toEqual({ rollMode: "blind" });
    expect(posted[0].data.flavor).toMatch(/CarteMJ\.die.*"before":13,"after":19/);
  });
  it("a label with nothing left once cleaned: no empty brackets, which Foundry cannot parse", async () => {
    for ( const label of ["", "[]", " {@} "] ) {
      await rollSearchCheck(actor, "prc", { ...die, label });
      expect(state.config.rolls[0].parts).toEqual(["6"]);
    }
  });
  it("without a card (a neighbour's roll): nothing posted; a reroll changes the roll", async () => {
    state.next = 18;
    expect(await rollSearchCheck(actor, "inv", { kind: "reroll", label: "Heroic" })).toMatchObject({ total: 23, before: 13 });
    expect(posted).toEqual([]);
  });
  it("nothing chosen: dnd5e's own blind card, as before", async () => {
    await rollSearchCheck(actor, "prc", null, { card: true });
    expect(state.message).toEqual({ rollMode: "blind" });
    expect(posted).toEqual([]);
  });
});
