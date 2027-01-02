/**
 * Issue #494: a question asked of another client is waited for as long as its window can last there (`answerWaitMs`), and an answer that
 * comes once the asking side gave up counts for nothing and is told (`lateAnswer`). Same mechanism as the reactions
 * (`reaction-late-answer.test.mjs`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
const { answerWaitMs } = await import("../module/scripts/adapter/table/dialogs.mjs");
const { handleChoiceQuery, askChoice } = await import("../module/scripts/adapter/engine/choices.mjs");
const { handlePortentQuery } = await import("../module/scripts/adapter/characters/portent.mjs");
const { handleZoneChoiceQuery } = await import("../module/scripts/adapter/areas/zone-choice.mjs");
const { handleAllocationQuery } = await import("../module/scripts/adapter/spells/projectiles.mjs");
const { handleEmptyConcentrationQuery } = await import("../module/scripts/adapter/spells/concentration.mjs");

let saved, settings, warned, actor, answer, elapsed;
beforeEach(() => {
  vi.useFakeTimers();
  saved = { game: globalThis.game, ui: globalThis.ui, fromUuid: globalThis.fromUuid, foundry: globalThis.foundry, Hooks: globalThis.Hooks, ChatMessage: globalThis.ChatMessage };
  settings = { combatWindowSeconds: 60, combatWindowUnlimited: false };
  warned = []; answer = null; elapsed = 0;
  actor = { uuid: "Actor.a", name: "Hero", getFlag: () => ({ rolls: [7], turn: null }), setFlag: vi.fn(async () => {}) };
  const users = Object.assign([], { activeGM: null, get: () => null });
  globalThis.game = { ...saved.game, user: { id: "me", isGM: true }, users, combat: null, settings: { get: (_, key) => settings[key] }, i18n: { localize: k => k, format: k => k, lang: "en" } };
  globalThis.ui = { notifications: { warn: m => warned.push(m), info: () => {} } };
  globalThis.Hooks = { ...saved.Hooks, callAll: () => {}, on: () => 0 };
  globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}), create: vi.fn(async () => {}) } };
  globalThis.fromUuid = async () => actor;
  // The window: answered `elapsed` ms after the question came.
  const DialogV2 = { wait: async () => { vi.setSystemTime(Date.now() + elapsed); return answer; } };
  globalThis.foundry = { ...saved.foundry, utils: { ...saved.foundry?.utils, escapeHTML: s => s, randomID: () => "id" }, applications: { ...saved.foundry?.applications, api: { DialogV2 } } };
});
afterEach(() => { vi.useRealTimers(); Object.assign(globalThis, saved); });

describe("how long the asking side waits", () => {
  it("outlasts a window of its own delay opened behind another one, at every delay of the setting", () => {
    for ( const s of [3, 10, 30, 60] ) {
      settings.combatWindowSeconds = s;
      for ( const own of [s, s * 2, 20, 30] ) expect(answerWaitMs(own)).toBeGreaterThan(((s + 3) + own) * 1000);
      expect(answerWaitMs()).toBe(answerWaitMs(s));
    }
  });
  it("a choice with its own delay is waited for with that delay, and always has an end", async () => {
    const query = vi.fn(async () => ({ id: "a" }));
    const player = { id: "p", active: true, isGM: false, name: "P", query };
    const list = [player];
    globalThis.game.users = { map: fn => list.map(fn), get: () => player, activeGM: null };
    const owned = { ...actor, testUserPermission: () => true };
    await askChoice(owned, { options: [], seconds: 20 });
    await askChoice(owned, { options: [] });
    expect(query.mock.calls.map(c => c[2].timeout)).toEqual([answerWaitMs(20), answerWaitMs()]);
    for ( const c of query.mock.calls ) expect(Number.isFinite(c[2].timeout)).toBe(true);
  });
});

describe("on the side that answers: in time it counts, too late it does nothing and says so", () => {
  const cases = {
    choice: ["pick1", ctx => handleChoiceQuery({ actor: "Actor.a", item: "x", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] }, ctx), { id: "b" }, null],
    Portent: ["v7", ctx => handlePortentQuery({ actor: "Actor.a", subject: "s", kind: "attack", item: "x" }, ctx), { value: 7 }, null],
    area: [{ tokens: ["t"] }, ctx => handleZoneChoiceQuery({ actor: "Actor.a", item: "x", candidates: [] }, ctx), { tokens: ["t"] }, null],
    darts: [{ t: 3 }, ctx => handleAllocationQuery({ actor: "Actor.a", item: "x", count: 3, targets: [{ token: "t", name: "T" }] }, ctx), { counts: { t: 3 } }, null],
    "empty concentration": ["end", ctx => handleEmptyConcentrationQuery({ actor: "Actor.a", spell: "x" }, ctx), true, false]
  };
  for ( const [name, [given, ask, inTime, late]] of Object.entries(cases) ) {
    it(name, async () => {
      answer = given;
      elapsed = 55000;
      expect(await ask({ timeout: answerWaitMs() })).toEqual(inTime);
      expect(await ask({})).toEqual(inTime);   // asked on this very client: no wait to outlast
      expect(warned).toEqual([]);
      actor.setFlag.mockClear();
      elapsed = 6000;
      expect(await ask({ timeout: 5000 })).toEqual(late);
      expect(actor.setFlag).not.toHaveBeenCalled();
      expect(warned).toEqual(["DND5ECOMBAT.ReactionTropTard"]);
    });
  }
});
