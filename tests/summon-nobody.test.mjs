/**
 * SUI-83, the three readings of « whose summon is it » no other test calls: who may pay a summon's reaction (`summonedBy`), the summoner's
 * tokens an aura looks for (`summonerTokens`), the order given to a companion (`markCommanded`). Each with a usual token and with the
 * same one placed « without DAS ».
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

vi.mock("../module/scripts/adapter/content/content.mjs", async original => ({ ...await original(),
  contentOf: item => ({ entry: item?.rule ?? null }) }));

let summonedBy, summonerTokens, markCommanded;
const docs = new Map();
beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.foundry = { ...globalThis.foundry, utils: { ...globalThis.foundry?.utils, isNewerVersion: () => false, throttle: fn => fn, debounce: fn => fn } };
  globalThis.CONFIG = { queries: {}, DND5E: {} };
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  globalThis.game = { combat: { round: 3 }, settings: { get: () => undefined }, modules: { get: () => null }, user: { isGM: true }, users: {}, i18n: { lang: "en", localize: k => k } };
  ({ summonedBy } = await import("../module/scripts/adapter/engine/reactions.mjs"));
  ({ summonerTokens } = await import("../module/scripts/runtime/areas/auras.mjs"));
  ({ markCommanded } = await import("../module/scripts/runtime/turn/turn.mjs"));
}, 60000);

let ranger, item, usual, without;
beforeEach(() => {
  docs.clear();
  ranger = { uuid: "Actor.ranger", getActiveTokens: () => [{ uuid: "Scene.s.Token.ranger" }] };
  item = { id: "companion", uuid: "Actor.ranger.Item.companion", name: "Companion", actor: ranger, rule: { summon: { commanded: { activity: "order" } } } };
  docs.set(item.uuid, item);
  const beast = (id, flags) => {
    const token = { id, name: id, flags: { "dnd5e-combat": flags }, getFlag(scope, key) { return this.flags[scope]?.[key]; } };
    token.actor = { uuid: `Actor.${id}`, token, isOwner: true, setFlag: vi.fn(async () => {}),
      getFlag: (_scope, key) => ({ "summon.origin": item.uuid, summon: { origin: item.uuid } })[key] };
    return token;
  };
  usual = beast("usual", {});
  without = beast("without", { vanilla: true });
  globalThis.canvas = { scene: { tokens: [usual, without] } };
});

describe("a token placed « without DAS » is nobody's summon", () => {
  it("summonedBy: only its summoner pays for a summon's reaction, nobody for the other", () => {
    expect(summonedBy(usual.actor, ranger.uuid)).toBe(true);
    expect(summonedBy(usual.actor, "Actor.other")).toBe(false);
    expect(summonedBy(without.actor, ranger.uuid)).toBe(false);
  });

  it("summonerTokens: the summoner's tokens, none for the other", () => {
    expect(summonerTokens(usual)).toEqual(["Scene.s.Token.ranger"]);
    expect(summonerTokens(without)).toEqual([]);
  });

  it("markCommanded: the order marks the usual companion for this round, not the other", async () => {
    await markCommanded({ id: "order", item });
    expect(usual.actor.setFlag).toHaveBeenCalledWith("dnd5e-combat", "commanded", 3);
    expect(without.actor.setFlag).not.toHaveBeenCalled();
  });

  it("markCommanded, opposite: another activity of the item orders nothing", async () => {
    await markCommanded({ id: "attack", item });
    expect(usual.actor.setFlag).not.toHaveBeenCalled();
  });
});
