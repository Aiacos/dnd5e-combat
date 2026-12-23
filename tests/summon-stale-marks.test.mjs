/**
 * « Assign Token » writes the whole placed token, flags included, into the actor's prototype, and dnd5e reuses that actor for the next
 * summons: what the engine noted on one token must not come with another.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
const { registerStaleMarks } = await import("../module/scripts/runtime/summons/stale-marks.mjs");

/** Notes of a token's own life: a placed object's, a steed's, a banished creature's… */
const MARKS = { object: true, createdTurn: "c.1.0", summonedBy: "Actor.a.ActiveEffect.old", expiresAt: 60, pulseDamage: 40, stoppedOn: "c.1.0",
  ridden: "rider", mountedOn: "steed", banished: { wasHidden: false }, climb: { from: "walk" }, crawl: { from: null }, ceilingFlip: { scaleY: 1 },
  formRevert: { uuid: "Actor.b" }, etherealPrevAction: "walk", stealth: { spottedBy: [] } };
/** What the GM chose for the creature. */
const CHOSEN = { faction: "cult", stance: "neutral", notCombatant: true, coneAngle: 90 };
const CAST = { summonItem: { name: "Scroll" }, vanilla: true, noBody: true };

const call = (hook, ...args) => Promise.all(routes.filter(r => r.hook === hook).map(r => r.handler(...args)));

beforeEach(() => {
  routes.length = 0;
  globalThis.game = { user: { id: "gm" } };
  globalThis.foundry = { ...globalThis.foundry, data: { operators: { ForcedDeletion: class { gone = true; } } } };
  registerStaleMarks();
});
afterEach(() => { delete globalThis.game; });

describe("a new summon made from a prototype that carries another token's marks", () => {
  it("keeps what this cast wrote, the GM's choices and the other modules' flags, nothing else", () => {
    const data = { name: "Steed", flags: { "dnd5e-combat": { ...MARKS, ...CHOSEN, ...CAST }, "darsh-animations": { a: 1 } } };
    call("dnd5e.summonToken", {}, {}, data, {});
    expect(data.flags).toEqual({ "dnd5e-combat": { ...CHOSEN, ...CAST }, "darsh-animations": { a: 1 } });
  });

  const config = tokenUpdates => ({ actor: { prototypeToken: { flags: { "dnd5e-combat": { ...CAST } } } }, tokenUpdates });
  it("the former cast's own marks are overridden: « without DAS » does not come back with an ordinary cast", () => {
    const c = config({});
    call("dnd5e.preSummonToken", {}, {}, c, {});
    expect(c.tokenUpdates).toEqual({ "flags.dnd5e-combat.vanilla": null, "flags.dnd5e-combat.summonItem": null, "flags.dnd5e-combat.noBody": null });
  });

  it("a mark overridden leaves nothing on the new token", () => {
    const data = { flags: { "dnd5e-combat": { vanilla: null, summonItem: null, noBody: true } } };
    call("dnd5e.summonToken", {}, {}, data, {});
    expect(data.flags["dnd5e-combat"]).toEqual({ noBody: true });
  });

  it("opposite: those this cast has already written stay", () => {
    const c = config({ "flags.dnd5e-combat.vanilla": true, "flags.dnd5e-combat.summonItem": { name: "New" }, "flags.dnd5e-combat.noBody": true });
    const before = { ...c.tokenUpdates };
    call("dnd5e.preSummonToken", {}, {}, c, {});
    expect(c.tokenUpdates).toEqual(before);
  });

  it("opposite: a clean prototype, nothing is written", () => {
    const c = { actor: { prototypeToken: { flags: {} } }, tokenUpdates: {} }, data = { name: "Wolf" };
    call("dnd5e.preSummonToken", {}, {}, c, {});
    call("dnd5e.summonToken", {}, {}, data, {});
    expect([c.tokenUpdates, data]).toEqual([{}, { name: "Wolf" }]);
  });

  it("a cast without DAS, which silences the engine's hooks, is concerned too", () => {
    for ( const r of routes.filter(r => r.hook.startsWith("dnd5e.")) ) expect(r.options.always, r.hook).toBe(true);
  });
});

describe("« Assign Token »", () => {
  /** The core's button: `actor.update({ prototypeToken }, { diff: false, recursive: false, noHook: true })`, so no `preUpdateActor`. */
  const assign = async (flags, { userId="gm", isToken=false }={}) => {
    const actor = { isToken, prototypeToken: { flags }, update: vi.fn(async () => {}) };
    await call("updateActor", actor, { prototypeToken: { flags } }, { diff: false, recursive: false }, userId);
    return actor.update;
  };

  it("the marks are taken out of the prototype once it is written, the GM's choices stay", async () => {
    const update = await assign({ "dnd5e-combat": { ...MARKS, ...CHOSEN, ...CAST }, other: { b: 2 } });
    expect(update).toHaveBeenCalledTimes(1);
    const keys = Object.keys(update.mock.calls[0][0]);
    expect(keys.sort()).toEqual([...Object.keys(MARKS), ...Object.keys(CAST)].map(k => `prototypeToken.flags.dnd5e-combat.${k}`).sort());
    expect(Object.values(update.mock.calls[0][0]).every(v => v.gone)).toBe(true);
  });

  it("opposite: nothing to take out, another client's write, a token's own actor: nothing is written", async () => {
    expect(await assign({ "dnd5e-combat": { ...CHOSEN } })).not.toHaveBeenCalled();
    expect(await assign({})).not.toHaveBeenCalled();
    expect(await assign({ "dnd5e-combat": MARKS }, { userId: "player" })).not.toHaveBeenCalled();
    expect(await assign({ "dnd5e-combat": MARKS }, { isToken: true })).not.toHaveBeenCalled();
  });

  it("opposite: an update that does not touch the prototype is not looked at", async () => {
    const actor = { prototypeToken: { flags: { "dnd5e-combat": MARKS } }, update: vi.fn() };
    await call("updateActor", actor, { name: "Wolf" }, {}, "gm");
    expect(actor.update).not.toHaveBeenCalled();
  });
});
