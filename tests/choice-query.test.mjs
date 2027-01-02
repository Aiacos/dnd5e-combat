/**
 * §472: a choice window asked by a player's client keeps none of the engine's own dressing — no heading, class or title of its own, which
 * could pass for the engine's or the GM's question. Asked by a GM, or on this client itself, it keeps them all.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

const shown = [];
vi.mock("../module/scripts/adapter/table/dialogs.mjs", () => ({ timedWait: async config => { shown.push(config); return "pick0"; }, inLine: fn => fn() }));
vi.mock("../module/scripts/adapter/table/awaiting.mjs", () => ({ whileAwaiting: (_actor, _kind, fn) => fn() }));
vi.mock("../module/scripts/adapter/table/player-wait.mjs", () => ({ queryPlayer: vi.fn(), waitLabel: k => k, lateAnswer: () => () => false }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ rollerFor: () => null }));
const { handleChoiceQuery } = await import("../module/scripts/adapter/engine/choices.mjs");

const kept = { game: globalThis.game, fromUuid: globalThis.fromUuid };
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
beforeEach(() => {
  shown.length = 0;
  globalThis.game = { i18n: { localize: k => k, format: (k, d) => `${k} ${d.name}` } };
  globalThis.fromUuid = async () => ({ name: "Hero" });
});
const payload = { actor: "Actor.a", item: "Bless", prompt: "?", options: [{ id: "a", label: "A" }], title: "The GM asks", heading: "<h1>GM</h1>", classes: ["engine"] };

describe("§472: who may dress a choice window", () => {
  it("a player's query: the engine's own title, no heading, no class", async () => {
    expect(await handleChoiceQuery(payload, { user: { isGM: false, isSelf: false } })).toEqual({ id: "a" });
    expect(shown[0].window.title).toBe("DND5ECOMBAT.ChoixTitre Hero");
    expect(shown[0].content).toBe("<p>?</p>");
    expect(shown[0].classes).toEqual(["das-themed"]);
  });
  it("a GM's query, or this client's own: as asked", async () => {
    await handleChoiceQuery(payload, { user: { isGM: true, isSelf: false } });
    await handleChoiceQuery(payload);
    for ( const config of shown ) {
      expect(config.window.title).toBe("The GM asks");
      expect(config.content).toBe("<h1>GM</h1><p>?</p>");
      expect(config.classes).toEqual(["engine", "das-themed"]);
    }
  });
});
