import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * An object whose removal ends its spell (Spiritual Weapon), taken to another scene: the core creates its token there, with the same id,
 * then deletes the first one and says where it went (`replacements`). That deletion is not a dismissal.
 */
const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", async original => ({ ...(await original()), log: () => {}, loc: key => key, notice: () => {} }));
const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");

let effect;
const weapon = scene => ({ id: "weapon", name: "Spiritual Weapon", uuid: `Scene.${scene}.Token.weapon`, getFlag: (_scope, key) => ({ endsSpell: true, summonedBy: "effect" })[key] });
const removed = (token, operation={}) => Promise.all(routes.filter(r => r.hook === "deleteToken").map(r => r.handler(token, operation, "gm")));

beforeEach(() => {
  routes.length = 0;
  globalThis.CONFIG = { queries: {} };
  globalThis.ui = { notifications: { info: vi.fn() } };
  effect = { name: "Concentrating", delete: vi.fn(async () => {}) };
  globalThis.fromUuidSync = () => effect;
  registerPilot();
});
afterEach(() => { for ( const key of ["CONFIG", "ui", "fromUuidSync", "game"] ) delete globalThis[key]; });

describe("an object whose removal ends its spell", () => {
  it("taken to another scene by a teleport, the spell goes on", async () => {
    globalThis.game = { scenes: [{ tokens: [] }, { tokens: [weapon("there")] }] };
    await removed(weapon("here"), { replacements: { weapon: "Scene.there.Token.weapon" } });
    expect(effect.delete).not.toHaveBeenCalled();
  });
  it("removed by hand, there or here, the spell ends", async () => {
    globalThis.game = { scenes: [{ tokens: [] }, { tokens: [] }] };
    await removed(weapon("there"));
    await removed(weapon("here"), { replacements: { another: "Scene.there.Token.another" } });
    expect(effect.delete).toHaveBeenCalledTimes(2);
  });
});
