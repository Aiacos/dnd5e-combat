/**
 * REA-118, REA-119 — a reaction asked of another client is waited for as long as its window can last there, whatever the window delay set
 * in the world; an answer that comes once the asking side gave up uses nothing and says so.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { questionWaitMs, tooLate } from "../module/scripts/core/table/question-wait.mjs";
const { handleReactionQuery, setReactionSpellGate } = await import("../module/scripts/adapter/engine/reactions.mjs");

describe("how long the asking side waits", () => {
  it("covers a window opened behind another one, then a second one, at every delay the setting allows", () => {
    for ( const seconds of [3, 10, 30, 60] ) {
      const capMs = (seconds + 3) * 1000;
      expect(questionWaitMs({ seconds, capMs })).toBeGreaterThan(2 * (capMs + seconds * 1000));
    }
  });
  it("too late near the end of the wait; never without one", () => {
    expect(tooLate({ elapsed: 22000, timeout: 60000 })).toBe(false);
    expect(tooLate({ elapsed: 59500, timeout: 60000 })).toBe(true);
    expect(tooLate({ elapsed: 61000, timeout: 60000 })).toBe(true);
    expect(tooLate({ elapsed: 1e9 })).toBe(false);
  });
});

describe("on the side of the one who reacts", () => {
  let saved, warned, use, actor, activity;
  beforeEach(() => {
    vi.useFakeTimers();
    saved = { game: globalThis.game, ui: globalThis.ui, fromUuid: globalThis.fromUuid };
    warned = [];
    use = vi.fn(async () => null);
    actor = { uuid: "Actor.a", name: "Hero", isOwner: true, items: [], effects: [], statuses: new Set() };
    activity = { uuid: "Actor.a.Item.i.Activity.x", type: "utility", actor, use, item: { type: "spell", name: "Counterspell", system: {}, effects: [] } };
    globalThis.game = { ...saved.game, user: { isGM: false }, settings: { get: () => undefined }, i18n: { localize: k => k, format: k => k } };
    globalThis.ui = { notifications: { warn: m => warned.push(m) } };
    globalThis.fromUuid = async uuid => ({ "Actor.a": actor, [activity.uuid]: activity })[uuid] ?? null;
  });
  afterEach(() => { vi.useRealTimers(); setReactionSpellGate(null); Object.assign(globalThis, saved); });

  /** The gate a reaction spell passes stands for the time that goes by before the answer is used. */
  const answerAfter = (ms, context) => {
    setReactionSpellGate(async () => { vi.setSystemTime(Date.now() + ms); return true; });
    return handleReactionQuery({ actor: "Actor.a", prompt: { key: "k", data: {} }, auto: true, options: [{ activity: activity.uuid, name: "Counterspell" }] }, context);
  };

  it("too late: nothing used, the player is told", async () => {
    expect(await answerAfter(6000, { timeout: 5000 })).toBeNull();
    expect(use).not.toHaveBeenCalled();
    expect(warned).toEqual(["DND5ECOMBAT.ReactionTropTard"]);
  });
  it("opposites: in time, or asked on this very client: used, nothing said", async () => {
    await answerAfter(6000, { timeout: 60000 });
    await answerAfter(6000);
    expect(use).toHaveBeenCalledTimes(2);
    expect(warned).toEqual([]);
  });
});
