import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * An object whose removal ends its spell (Spiritual Weapon), taken to another scene: the core creates its token there, with the same id,
 * then deletes the first one and says where it went (`replacements`). That deletion is not a dismissal.
 */
const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/shared.mjs", async original => ({ ...(await original()), log: () => {}, loc: key => key, notice: () => {} }));
const commands = [];
vi.mock("../module/scripts/adapter/summons/pilot.mjs", async original => ({ ...(await original()), pilotOf: token => token.pilot ?? null,
  summonerCombatant: pilot => pilot.combatant, turnKey: () => "c.2.0", commandKey: pilot => pilot.token.id,
  writeCommand: async (_combatant, pilot, state) => commands.push([pilot.token.id, state]) }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", async original => ({ ...(await original()), isOwnTurn: () => true }));
const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");

let effect;
const weapon = scene => ({ id: "weapon", name: "Spiritual Weapon", uuid: `Scene.${scene}.Token.weapon`, getFlag: (_scope, key) => ({ endsSpell: true, summonedBy: "effect" })[key] });
const removed = (token, operation={}) => Promise.all(routes.filter(r => r.hook === "deleteToken").map(r => r.handler(token, operation, "gm")));

beforeEach(() => {
  routes.length = 0;
  commands.length = 0;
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

describe("a piloted object's token created during its caster's turn", () => {
  const created = async flags => {
    const token = { id: "weapon", name: "Spiritual Weapon", getFlag: (_scope, key) => flags[key], update: vi.fn(async () => {}) };
    token.pilot = { token, rule: { onCast: "use" }, summon: {}, combatant: { combat: {} } };
    await Promise.all(routes.filter(r => r.hook === "createToken").map(r => r.handler(token, {}, "gm")));
    return token;
  };
  it("cast: one use is offered with it", async () => {
    await created({});
    expect(commands).toEqual([["weapon", { turn: "c.2.0", paid: true, move: false, used: 0 }]]);
  });
  it("the copy a change of scene creates: no command offered, the paid one is kept", async () => {
    const token = await created({ object: true, endsSpell: true, summonedBy: "effect" });
    expect(commands).toEqual([]);
    expect(token.update).not.toHaveBeenCalled();
  });
});
