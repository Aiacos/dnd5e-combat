/**
 * SUI-83: the mark of a cast « without DAS » reaches the token it summons. dnd5e builds the token from four fields of the hook's
 * configuration only (summon.mjs, `getTokenData`): the mark must be in `tokenUpdates`.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";

const routes = {};
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(), route: (hook, handler, options) => { (routes[hook] ??= []).push({ handler, options }); } }));
let state;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game = { settings: { get: () => [], register() {} }, modules: { get: () => null }, i18n: { localize: k => k, format: k => k, lang: "en" } };
  globalThis.foundry = { ...globalThis.foundry, utils: { ...globalThis.foundry?.utils, isNewerVersion: () => false } };
  state = await import("../module/scripts/adapter/table/vanilla-state.mjs");
  (await import("../module/scripts/runtime/table/vanilla.mjs")).registerVanilla();
}, 60000);
beforeEach(() => state.resetVanilla());

const summon = uuid => {
  const config = { actor: {}, placement: {}, tokenUpdates: {}, actorUpdates: {} };
  for ( const { handler } of routes["dnd5e.preSummonToken"] ) handler({ uuid }, {}, config, {});
  return config;
};

describe("a creature summoned without DAS", () => {
  it("the mark goes to the token's data, nowhere else", () => {
    state.markPending(["Item.i.Activity.a"]);
    expect(summon("Item.i.Activity.a")).toEqual({ actor: {}, placement: {}, tokenUpdates: { "flags.dnd5e-combat.vanilla": true }, actorUpdates: {} });
    expect(routes["dnd5e.preSummonToken"][0].options).toMatchObject({ always: true, marks: true });
  });

  it("opposite: an ordinary cast is not marked", () => {
    state.markPending(["Item.other"]);
    expect(summon("Item.i.Activity.a").tokenUpdates).toEqual({});
  });
});
