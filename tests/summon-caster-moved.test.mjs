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
const scene = id => { const s = { id, tokens: [], regions: [] };
  for ( const list of [s.tokens, s.regions] ) list.has = docId => list.some(d => d.id === docId);
  return s; };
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

/** An area on `parent`, with the flags dnd5e and the engine write on it. */
function area(parent, id, at) {
  const flags = { dnd5e: { activity: `${spell(at)}.Activity.a`, item: spell(at), origin: at, spellLevel: 3 }, "dnd5e-combat": { concentration: effect(at), area: { on: [] } } };
  const region = { id, uuid: `Scene.${parent.id}.Region.${id}`, parent, flags, update: vi.fn(async () => {}) };
  parent.regions.push(region);
  return region;
}

/** What carries effects and items: an actor, an item. */
const bearer = ({ effects=[], items=[] }) => ({ effects, items, updateEmbeddedDocuments: vi.fn(async () => {}) });
/** An unlinked token on `parent` whose actor is `actor` and whose source keeps `delta`. */
function standing(parent, id, actor, delta) {
  const token = { id, parent, actorLink: false, _source: { delta }, getFlag: () => undefined, ...(actor ? { actor } : {}) };
  parent.tokens.push(token);
  return token;
}

beforeEach(() => {
  routes.length = 0;
  [here, there] = [scene("here"), scene("there")];
  globalThis.game = { scenes: [here, there], actors: new Map() };
  globalThis.fromUuidSync = () => null;
  registerLeash();
});
afterEach(() => { delete globalThis.game; delete globalThis.fromUuidSync; });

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

  it("a linked caster: its area names the actor, and its origin never becomes a token of another scene", async () => {
    const region = { id: "fog", parent: here, update: vi.fn(async () => {}), flags: { dnd5e: { activity: "Actor.pc.Item.fog.Activity.a", item: "Actor.pc.Item.fog", origin: HERE } } };
    here.regions.push(region);
    await leaves(caster, gone);
    expect(region.update).not.toHaveBeenCalled();
  });

  it("the usage card of its area, which is played again, names it there", async () => {
    const cloud = area(here, "cloud", HERE);
    cloud.flags["dnd5e-combat"].area = { usage: "card" };
    const card = { speaker: { scene: "here", token: "caster", alias: "Priest" }, update: vi.fn(async () => {}),
      _source: { system: { activity: { id: "a", uuid: `${spell(HERE)}.Activity.a` }, item: { uuid: spell(HERE) } } } };
    game.messages = new Map([["card", card]]);
    globalThis.fromUuidSync = uuid => (uuid === THERE ? { id: "caster2", parent: there, actor: { effects: [] } } : null);
    await leaves(caster, gone);
    expect(card.update).toHaveBeenCalledExactlyOnceWith({ "system.activity.uuid": `${spell(THERE)}.Activity.a`, "system.item.uuid": spell(THERE),
      "speaker.scene": "there", "speaker.token": "caster2" });
  });

  it("its effects on another creature, held by its concentration or not: the concentration and every origin", async () => {
    const save = at => `${spell(at)}.Activity.a`;
    const paralysis = { id: "held", flags: { dnd5e: { dependentOn: effect(HERE) } }, _source: { origin: save(HERE),
      system: { origin: { activity: save(HERE), actor: `${HERE}.Actor.priest`, effect: effect(HERE), item: null, message: "ChatMessage.m" } } } };
    const blindness = { id: "blind", flags: {}, _source: { system: { origin: { activity: save(HERE) } } } };
    const theirs = { id: "theirs", flags: { dnd5e: { dependentOn: effect(`${HERE}2`) } }, _source: { origin: "Actor.x.Item.y" } };
    const pc = bearer({ effects: [paralysis, theirs] }), goblin = bearer({ effects: [blindness] });
    game.actors.set("pc", pc);
    standing(here, "goblin", goblin, { effects: [blindness._source] });
    await leaves(caster, gone);
    expect(pc.updateEmbeddedDocuments).toHaveBeenCalledExactlyOnceWith("ActiveEffect", [{ _id: "held", "flags.dnd5e.dependentOn": effect(THERE), origin: save(THERE),
      "system.origin.activity": save(THERE), "system.origin.actor": `${THERE}.Actor.priest`, "system.origin.effect": effect(THERE) }]);
    expect(goblin.updateEmbeddedDocuments).toHaveBeenCalledExactlyOnceWith("ActiveEffect", [{ _id: "blind", "system.origin.activity": save(THERE) }]);
  });

  it("the enchantment on its own weapon, and an item its concentration gave", async () => {
    const enchantment = { id: "ench", flags: { dnd5e: { dependentOn: effect(HERE) } }, _source: { system: { origin: { activity: `${spell(HERE)}.Activity.e` } } } };
    const mace = { ...bearer({ effects: [enchantment] }), id: "mace", flags: {}, _source: {} };
    const given = { ...bearer({}), id: "given", flags: { dnd5e: { dependentOn: effect(HERE) } }, _source: {} };
    const actor = bearer({ items: [mace, given] });
    standing(there, "caster", actor, { items: [enchantment] });
    await leaves(caster, gone);
    expect(mace.updateEmbeddedDocuments).toHaveBeenCalledExactlyOnceWith("ActiveEffect", [{ _id: "ench", "flags.dnd5e.dependentOn": effect(THERE),
      "system.origin.activity": `${spell(THERE)}.Activity.e` }]);
    expect(actor.updateEmbeddedDocuments).toHaveBeenCalledExactlyOnceWith("Item", [{ _id: "given", "flags.dnd5e.dependentOn": effect(THERE) }]);
  });

  it("opposite: the actor of an unlinked token that does not name it is not even built; a linked caster looks nowhere", async () => {
    const token = standing(here, "rat", null, { effects: [{ origin: spell(`${HERE}2`) }] });
    const build = vi.fn(() => null);
    Object.defineProperty(token, "actor", { get: build });
    const pc = bearer({ effects: [{ id: "e", flags: { dnd5e: { dependentOn: effect(HERE) } }, _source: {} }] });
    await leaves(caster, gone);
    expect(build).not.toHaveBeenCalled();
    game.actors.set("pc", pc);
    await leaves({ id: "caster", uuid: HERE, parent: here, actorLink: true }, gone);
    expect(pc.updateEmbeddedDocuments).not.toHaveBeenCalled();
  });

  it("its area, left behind: its concentration and its spell, the rest untouched", async () => {
    const cloud = area(here, "cloud", HERE), theirs = area(here, "fog", `${HERE}2`);
    await leaves(caster, gone);
    expect(cloud.update).toHaveBeenCalledExactlyOnceWith({ "flags.dnd5e.activity": `${spell(THERE)}.Activity.a`, "flags.dnd5e.item": spell(THERE),
      "flags.dnd5e-combat.concentration": effect(THERE) });
    expect(theirs.update).not.toHaveBeenCalled();
  });

  it("an area gone meanwhile is not written", async () => {
    const cloud = area(here, "cloud", HERE);
    here.regions.has = () => false;
    await leaves(caster, gone);
    expect(cloud.update).not.toHaveBeenCalled();
  });

  it("the traces of its spells, on its new actor: concentration and spell, in one write", async () => {
    const actor = bearer({ effects: [
      { id: "blade", flags: { "dnd5e-combat": { trace: spell(HERE), traceConcentration: effect(HERE), traceSetAside: "sword" } } },
      { id: "other", flags: { "dnd5e-combat": { trace: "Actor.x.Item.y" } } }, { id: "plain", flags: {} }] });
    standing(there, "caster", actor, { effects: [{ flags: { trace: spell(HERE) } }] });
    await leaves(caster, gone);
    expect(actor.updateEmbeddedDocuments).toHaveBeenCalledExactlyOnceWith("ActiveEffect", [{ _id: "blade", "flags.dnd5e-combat.trace": spell(THERE),
      "flags.dnd5e-combat.traceConcentration": effect(THERE) }]);
  });

  it("opposite: a caster removed for good changes nothing", async () => {
    const weapon = summoned(here, "weapon", { by: effect(HERE), origin: spell(HERE) });
    const cloud = area(here, "cloud", HERE);
    await leaves(caster, {});
    expect(cloud.update).not.toHaveBeenCalled();
    expect(weapon.update).not.toHaveBeenCalled();
    expect(weapon.actor.update).not.toHaveBeenCalled();
  });
});
