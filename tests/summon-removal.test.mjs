/**
 * The console errors of a summon that leaves (« undefined id [token] »): the engine deletes the token only — the core removes its
 * combatants, and would otherwise clear the movement history of a token already gone — and an object placed out of its spell's range
 * leaves once what its creation asks to write on it is written.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = [];
const far = { value: true };
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", async original => ({ ...await original(), log: () => {}, loc: key => key, notice: () => {} }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", async original => ({ ...await original(),
  pilotOf: token => ({ token, rule: { leash: true }, item: { name: "Mage Hand" } }), beyondSpellRange: () => far.value }));

globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
globalThis.CONFIG = { queries: {}, DND5E: {} };
globalThis.game = { settings: { get: () => undefined }, modules: { get: () => null }, user: { isGM: true }, users: {}, i18n: { lang: "en", localize: k => k } };

const { removeSummonsOf } = await import("../module/scripts/adapter/summons/summons.mjs");
const { vanish } = await import("../module/scripts/runtime/summons/pilot.mjs");
const { registerLeash } = await import("../module/scripts/runtime/summons/leash.mjs");
const { arriving } = await import("../module/scripts/runtime/summons/arrival.mjs").catch(() => ({ arriving: fn => fn }));

let done, scene, token;
beforeEach(() => {
  routes.length = 0;
  done = [];
  const tokens = new Map();
  const remove = ids => { for ( const id of ids ) { tokens.delete(id); done.push(`token ${id}`); } };
  scene = { id: "scene", deleteEmbeddedDocuments: async (_type, ids) => remove(ids),
    tokens: { has: id => tokens.has(id), filter: fn => [...tokens.values()].filter(fn) } };
  token = { id: "hand", name: "Hand", uuid: "Scene.scene.Token.hand", parent: scene, getFlag: (_scope, key) => ((key === "summonedBy") ? "effect" : undefined),
    delete: async () => remove(["hand"]) };
  tokens.set("hand", token);
  game.scenes = [scene];
  game.combats = [{ combatants: [{ id: "c1", sceneId: "scene", tokenId: "hand" }], deleteEmbeddedDocuments: async () => { done.push("combatant"); } }];
});

describe("a summon that leaves the fight: its token only, its combatant is the core's", () => {
  it("the concentration ends", async () => {
    expect(await removeSummonsOf("effect")).toBe(1);
    expect(done).toEqual(["token hand"]);
  });

  it("it vanishes (0 HP, out of range, long rest)", async () => {
    await vanish(token);
    expect(done).toEqual(["token hand"]);
  });
});

describe("an object placed out of its spell's range", () => {
  /** The listeners of its creation, the leash first: the order they are registered in does not matter. */
  async function create({ fails=false }={}) {
    registerLeash();
    const writes = arriving(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
      if ( fails ) throw new Error("refused");
      done.push(scene.tokens.has("hand") ? "written" : "written on a token already gone");
    });
    const jobs = [...routes.filter(r => r.hook === "createToken").map(r => r.handler), writes].map(fn => fn(token));
    await Promise.allSettled(jobs);
    await new Promise(resolve => setTimeout(resolve, 40));
  }

  it("leaves after the writes of its creation", async () => {
    await create();
    expect(done).toEqual(["written", "token hand"]);
  });

  it("leaves all the same when one of them fails", async () => {
    await create({ fails: true });
    expect(done).toEqual(["token hand"]);
  });

  it("opposite: in range, it stays", async () => {
    far.value = false;
    await create();
    far.value = true;
    expect(done).toEqual(["written"]);
  });
});
