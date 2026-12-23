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

describe("an object moved out of its spell's range", () => {
  /** dnd5e writes on the actor while `moveToken` is called: its mark, then Falling. */
  function move({ mark=30, disabled=false }={}) {
    registerLeash();
    const flags = {};
    const write = name => done.push(scene.tokens.has("hand") ? name : `${name} on a token already gone`);
    token.actor = { getFlag: (_scope, key) => flags[key], _falling: Promise.resolve() };
    globalThis.dnd5e = { settings: { disableFalling: disabled } };
    if ( mark !== null ) setTimeout(() => {
      write("mark");
      flags.lastMovedToken = token.uuid;
      token.actor._falling = new Promise(resolve => setTimeout(() => { write("falling"); resolve(); }, 60));
    }, mark);
    return Promise.all(routes.filter(r => r.hook === "moveToken").map(r => r.handler(token)));
  }

  it("leaves after what dnd5e writes for its move, however long it takes", async () => {
    await move({ mark: 120 });
    expect(done).toEqual(["mark", "falling", "token hand"]);
  });

  it("leaves without that wait when dnd5e writes nothing (falling turned off)", async () => {
    const start = Date.now();
    await move({ mark: null, disabled: true });
    expect(done).toEqual(["token hand"]);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it("back in range during that wait, it stays", async () => {
    setTimeout(() => { far.value = false; }, 60);
    await move({ mark: 120 });
    far.value = true;
    expect(done).toEqual(["mark", "falling"]);
  });

  it("leaves all the same when dnd5e's Falling write never ends", async () => {
    const moved = move({ mark: null, disabled: true });
    token.actor._falling = new Promise(() => {});
    await moved;
    expect(done).toEqual(["token hand"]);
  });

  it("leaves all the same when the write never comes", async () => {
    await move({ mark: null });
    expect(done).toEqual(["token hand"]);
  });

  it("opposite: in range, it stays", async () => {
    far.value = false;
    await move();
    await new Promise(resolve => setTimeout(resolve, 150));
    far.value = true;
    expect(done).toEqual(["mark", "falling"]);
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
