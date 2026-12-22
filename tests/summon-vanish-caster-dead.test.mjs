import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * #435: a killed caster gets several effects in a row; each `createActiveEffect` runs `onCasterDead`. Without serialisation,
 * both passes find the same `vanishesWithCaster` summon and delete it twice ("Token does not exist").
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
  token = { id: "summon", name: "Invocation", parent: scene, delete: vi.fn(() => new Promise(resolve => pending.push(() => { tokens.delete("summon"); resolve(); }))) };
  tokens.set(token.id, token);
  // The removal is slow: both passes are in flight at the same time.
  combat = {
    combatants: [{ id: "c1", sceneId: "scene", tokenId: "summon" }],
    deleteEmbeddedDocuments: vi.fn(async () => {})
  };
  globalThis.game = { scenes: [scene], combats: [combat] };
  globalThis.CONFIG = { queries: {} };
  registerPilot();
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; });

describe("#435: summon that vanishes with its dead caster", () => {
  it("two effects created at the caster's death remove the summon only once", async () => {
    const onCreate = routes.filter(r => r.hook === "createActiveEffect").map(r => r.handler);
    const caster = { id: "caster", uuid: "Actor.caster", statuses: new Set(["dead"]) };
    const runs = [];
    for ( const name of ["Mort", "Inconscient"] ) for ( const handler of onCreate ) runs.push(handler({ name, parent: caster }));
    for ( let i = 0; i < 10; i++ ) await Promise.resolve();
    pending.forEach(resolve => resolve());
    await Promise.all(runs);
    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();   // the core removes the combatant of a deleted token
    expect(token.delete).toHaveBeenCalledTimes(1);
  });
});
