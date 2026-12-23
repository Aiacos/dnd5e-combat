/**
 * An unlinked caster taken to another scene is another token there, so another actor: what it summoned must name the new one, or the object
 * is nobody's and outlives the concentration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.push({ hook, handler, options }) }));
vi.mock("../module/scripts/runtime/summons/pilot.mjs", () => ({ vanish: vi.fn() }));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", async original => ({ ...(await original()), leashedObjectsOf: () => [] }));
const { registerLeash } = await import("../module/scripts/runtime/summons/leash.mjs");

const HERE = "Scene.here.Token.caster", THERE = "Scene.there.Token.caster";
const effect = at => `${at}.Actor.priest.ActiveEffect.conc`, spell = at => `${at}.Actor.priest.Item.weapon`;

let here, there;
const scene = id => { const s = { id, tokens: [] }; s.tokens.has = tokenId => s.tokens.some(t => t.id === tokenId); return s; };
function summoned(parent, id, { by, origin, linked=false }) {
  const flags = { dnd5e: { summon: { origin } } };
  const token = { id, uuid: `Scene.${parent.id}.Token.${id}`, parent, actorLink: linked, actorId: `actor-${id}`, _source: { delta: linked ? undefined : { flags } },
    getFlag: (_scope, key) => ({ summonedBy: by })[key], update: vi.fn(async () => {}), actor: { flags, update: vi.fn(async () => {}) } };
  parent.tokens.push(token);
  return token;
}
async function leaves(token, operation) {
  await Promise.all(routes.filter(r => r.hook === "deleteToken").map(r => r.handler(token, operation, "gm")));
  await new Promise(resolve => setTimeout(resolve, 0));
}
const caster = { id: "caster", uuid: HERE, get parent() { return here; } };
const gone = { replacements: { caster: THERE } };

beforeEach(() => {
  routes.length = 0;
  [here, there] = [scene("here"), scene("there")];
  globalThis.game = { scenes: [here, there], actors: new Map() };
  registerLeash();
});
afterEach(() => { delete globalThis.game; });

describe("an unlinked caster goes to another scene", () => {
  it("the object gone with it, or left behind, names the caster's new token: concentration and spell", async () => {
    const moved = summoned(there, "weapon", { by: effect(HERE), origin: spell(HERE) });
    const left = summoned(here, "sphere", { by: effect(HERE), origin: spell(HERE) });
    await leaves(caster, gone);
    for ( const token of [moved, left] ) {
      expect(token.update).toHaveBeenCalledWith({ "flags.dnd5e-combat.summonedBy": effect(THERE) });
      expect(token.actor.update).toHaveBeenCalledWith({ "flags.dnd5e.summon.origin": spell(THERE) });
    }
  });

  it("a summon without concentration: its spell only", async () => {
    const illusion = summoned(there, "illusion", { origin: spell(HERE) });
    await leaves(caster, gone);
    expect(illusion.update).not.toHaveBeenCalled();
    expect(illusion.actor.update).toHaveBeenCalledTimes(1);
  });

  it("a summon placed by its own world actor: written on that actor", async () => {
    const wolf = summoned(there, "wolf", { origin: spell(HERE), linked: true });
    game.actors.set(wolf.actorId, wolf.actor);
    await leaves(caster, gone);
    expect(wolf.actor.update).toHaveBeenCalledWith({ "flags.dnd5e.summon.origin": spell(THERE) });
  });

  it("opposite: another caster's object, even with an id that begins the same, is left alone", async () => {
    const others = [summoned(there, "a", { by: "Actor.priest.ActiveEffect.conc", origin: "Actor.priest.Item.weapon" }),
      summoned(there, "b", { by: effect(`${HERE}2`), origin: spell(`${HERE}2`) })];
    await leaves(caster, gone);
    for ( const token of others ) {
      expect(token.update).not.toHaveBeenCalled();
      expect(token.actor.update).not.toHaveBeenCalled();
    }
  });

  it("opposite: a caster removed for good changes nothing", async () => {
    const weapon = summoned(here, "weapon", { by: effect(HERE), origin: spell(HERE) });
    await leaves(caster, {});
    expect(weapon.update).not.toHaveBeenCalled();
    expect(weapon.actor.update).not.toHaveBeenCalled();
  });
});
