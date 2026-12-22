/** MOV-55: a dead creature's square is not Difficult Terrain (runtime/movement/space-sharing.mjs, dnd5e's hooks). */
import { describe, it, expect, beforeAll, vi } from "vitest";

const DIFFICULT = "dnd5e.determineOccupiedGridSpaceDifficult";
const BLOCKING = "dnd5e.determineOccupiedGridSpaceBlocking";
const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(),
  route: (hook, handler) => routes.push([hook, handler]) }));

const tokenOf = (...statuses) => {
  const actor = { statuses: new Set(statuses), items: [], effects: [], flags: {}, system: {} };
  return { actor, document: { actor, flags: {}, getFlag: () => undefined } };
};
/** The tokens left in dnd5e's set once every handler of the hook has run. */
const left = (hook, ...tokens) => {
  const found = new Set(tokens);
  for ( const [name, handler] of routes ) if ( name === hook ) handler({ i: 0, j: 0, k: 0 }, tokenOf(), {}, found);
  return Array.from(found);
};

describe("the square of a dead creature (MOV-55)", () => {
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { settings: { get: () => undefined, register() {} }, user: { isGM: true }, users: {},
      modules: { get: () => null }, i18n: { localize: k => k, format: k => k, lang: "en" } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync = () => null;
    globalThis.CONFIG = { DND5E: {}, specialStatusEffects: { DEFEATED: "dead" }, queries: {}, Token: { movement: { actions: {} } } };
    globalThis.canvas = { tokens: {} };
    const { registerObjectPassage } = await import("../module/scripts/runtime/movement/space-sharing.mjs");
    registerObjectPassage();
  }, 60000);

  it("a corpse does not make its square difficult", () => {
    expect(left(DIFFICULT, tokenOf("dead"))).toEqual([]);
  });

  it("opposite: a living creature does, an unconscious one too, and next to a corpse as well", () => {
    const living = tokenOf(), dying = tokenOf("unconscious", "incapacitated");
    expect(left(DIFFICULT, living)).toEqual([living]);
    expect(left(DIFFICULT, dying)).toEqual([dying]);
    expect(left(DIFFICULT, tokenOf("dead"), living)).toEqual([living]);
  });

  it("who blocks a move stays dnd5e's answer", () => {
    const corpse = tokenOf("dead");
    expect(left(BLOCKING, corpse)).toEqual([corpse]);
  });
});
