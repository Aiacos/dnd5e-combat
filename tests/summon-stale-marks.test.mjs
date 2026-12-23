/**
 * « Assign Token » writes the whole placed token, flags included, into the actor's prototype, and dnd5e reuses that actor for the next
 * summons: what the engine noted on one summoned token must not come with another.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
const { registerPilot } = await import("../module/scripts/runtime/summons/pilot.mjs");

const MARKS = { object: true, createdTurn: "c.1.0", transposedTurn: "c.1.0", summonedBy: "Actor.a.ActiveEffect.old", endsSpell: true, endsAtZero: true,
  expiresAt: 60, pulseDamage: 40, pulseCounted: ["r"], stoppedOn: "c.1.0" };
const call = (hook, ...args) => routes.filter(r => r.hook === hook).forEach(r => r.handler(...args));

beforeEach(() => { routes.length = 0; globalThis.CONFIG = { queries: {} }; registerPilot(); });
afterEach(() => { delete globalThis.CONFIG; });

describe("the marks of another summoned token", () => {
  it("are not in the data of a new summon; what this cast asked for, and the rest, stays", () => {
    const data = { name: "Spiritual Weapon", flags: { "dnd5e-combat": { ...MARKS, summonItem: { name: "Scroll" }, vanilla: true }, "darsh-animations": { a: 1 } } };
    call("dnd5e.summonToken", {}, {}, data, {});
    expect(data.flags).toEqual({ "dnd5e-combat": { summonItem: { name: "Scroll" }, vanilla: true }, "darsh-animations": { a: 1 } });
  });

  it("do not enter an actor's prototype token", () => {
    const changes = { prototypeToken: { name: "Weapon", flags: { "dnd5e-combat": { ...MARKS, summonItem: {}, vanilla: true, kept: 1 }, other: { b: 2 } } } };
    call("preUpdateActor", {}, changes, {}, "gm");
    expect(changes.prototypeToken).toEqual({ name: "Weapon", flags: { "dnd5e-combat": { kept: 1 }, other: { b: 2 } } });
  });

  it("opposite: a token or an update without them is left as it is", () => {
    const data = { name: "Wolf" }, changes = { name: "Wolf" };
    call("dnd5e.summonToken", {}, {}, data, {});
    call("preUpdateActor", {}, changes, {}, "gm");
    expect([data, changes]).toEqual([{ name: "Wolf" }, { name: "Wolf" }]);
  });
});
