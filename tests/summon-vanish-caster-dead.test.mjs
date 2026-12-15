import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * #435 : le lanceur tué crée plusieurs effets d'affilée ; chaque `createActiveEffect` lance `onCasterDead`. Sans mise en série,
 * les deux passages trouvent la même invocation `vanishesWithCaster` et la suppriment deux fois (« Token does not exist »).
 */
const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.push({ hook, handler }) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: key => key, notice: () => {}, viaActiveGM: async () => {} }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", () => ({
  summonsOfWith: (actor, key) => (key === "vanishesWithCaster") ? [...globalThis.game.scenes].flatMap(s => [...s.tokens]) : []
}));

const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");

let scene, token, combat, pending;
beforeEach(() => {
  routes.length = 0;
  pending = [];
  const tokens = new Map();
  scene = { id: "scene", tokens: { has: id => tokens.has(id), [Symbol.iterator]: () => tokens.values() } };
  token = { id: "summon", name: "Invocation", parent: scene, delete: vi.fn(async () => { tokens.delete("summon"); }) };
  tokens.set(token.id, token);
  // Le retrait du combattant tarde : les deux passages sont en vol en même temps.
  combat = {
    combatants: [{ id: "c1", sceneId: "scene", tokenId: "summon" }],
    deleteEmbeddedDocuments: vi.fn(() => new Promise(resolve => pending.push(resolve)))
  };
  globalThis.game = { scenes: [scene], combats: [combat] };
  globalThis.CONFIG = { queries: {} };
  registerPilot();
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; });

describe("#435 : invocation qui disparaît avec son lanceur mort", () => {
  it("deux effets créés à la mort du lanceur ne retirent l'invocation qu'une fois", async () => {
    const onCreate = routes.filter(r => r.hook === "createActiveEffect").map(r => r.handler);
    const caster = { id: "caster", uuid: "Actor.caster", statuses: new Set(["dead"]) };
    const runs = [];
    for ( const name of ["Mort", "Inconscient"] ) for ( const handler of onCreate ) runs.push(handler({ name, parent: caster }));
    for ( let i = 0; i < 10; i++ ) await Promise.resolve();
    combat.combatants = [];
    pending.forEach(resolve => resolve());
    await Promise.all(runs);
    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
    expect(token.delete).toHaveBeenCalledTimes(1);
  });
});
