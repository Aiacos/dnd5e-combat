import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * Two deletions that came too early and put an error in the GM console: the token of an object at 0 HP while Dead is being written on
 * it (« undefined id »), and a Concentration request card while the core slides it into its notifications.
 */
const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", async original => ({ ...(await original()), log: () => {}, notice: () => {} }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", async original => ({ ...(await original()),
  readConcentrationPrompt: message => message.prompt ?? null, readConcentrationSave: message => message.save ?? null }));
vi.mock("../module/scripts/adapter/summons/summon-item.mjs", async original => ({ ...(await original()), summonItemOf: () => null }));

const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");
const { registerConcentration } = await import("../module/scripts/runtime/spells/concentration.mjs");

const handlers = hook => routes.filter(r => r.hook === hook).map(r => r.handler);

beforeEach(() => {
  vi.useFakeTimers();
  routes.length = 0;
  globalThis.CONFIG = { queries: {} };
  globalThis.foundry = { utils: { getProperty: (o, path) => path.split(".").reduce((v, k) => v?.[k], o) } };
});
afterEach(() => {
  vi.useRealTimers();
  for ( const key of ["CONFIG", "foundry", "game", "fromUuidSync"] ) delete globalThis[key];
});

describe("an object at 0 HP whose spell ends (Bigby's Hand)", () => {
  const CHANGE = { system: { attributes: { hp: { value: 0 } } } };
  let effect, actor, run;
  beforeEach(() => {
    globalThis.game = { scenes: [], combats: [] };
    effect = { name: "Concentrating", delete: vi.fn(async () => {}) };
    globalThis.fromUuidSync = () => effect;
    actor = { statuses: new Set(), flags: {}, getFlag: () => null, system: { attributes: { hp: { value: 0, max: 50 } } },
      token: { name: "Hand", getFlag: (_, key) => ({ endsAtZero: true, summonedBy: "effect" })[key] } };
    registerPilot();
    run = () => handlers("updateActor").map(h => h(actor, CHANGE));
  });

  it("waits for Dead to be written before it goes", async () => {
    const runs = run();
    await vi.advanceTimersByTimeAsync(200);
    expect(effect.delete).not.toHaveBeenCalled();
    actor.statuses.add("dead");
    await vi.advanceTimersByTimeAsync(60);
    await Promise.all(runs);
    expect(effect.delete).toHaveBeenCalledTimes(1);
  });

  it("healed in the meantime, it stays", async () => {
    const runs = run();
    await vi.advanceTimersByTimeAsync(200);
    actor.system.attributes.hp.value = 12;
    await vi.advanceTimersByTimeAsync(1100);
    await Promise.all(runs);
    expect(effect.delete).not.toHaveBeenCalled();
  });

  it("goes all the same when no state comes", async () => {
    const runs = run();
    await vi.advanceTimersByTimeAsync(1100);
    await Promise.all(runs);
    expect(effect.delete).toHaveBeenCalledTimes(1);
  });
});

describe("a Concentration request card served by the engine", () => {
  it("is deleted once the core has finished showing it", async () => {
    const card = { id: "card", type: "prompt", delete: vi.fn(async () => {}), prompt: { kind: "save", dc: 10, actor: { name: "Mage", system: { attributes: { hp: { value: 0 } } } } } };
    globalThis.game = { messages: new Map([["card", card]]) };
    registerConcentration();
    const runs = handlers("createChatMessage").map(h => h(card));
    await vi.advanceTimersByTimeAsync(200);
    expect(card.delete).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    await Promise.all(runs);
    expect(card.delete).toHaveBeenCalledTimes(1);
  });
});
