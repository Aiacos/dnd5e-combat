/**
 * #491 (ATK-72): which conditions give Disadvantage on an attack roll, read from dnd5e's own table (adapter/effects/conditions.mjs
 * `attackConditionsOf`): Poisoned on every attack, Heavily Encumbered on those of a physical ability, Exhaustion 3 with the 2014 rules.
 * `hasConditionEffect` below follows dnd5e 6.1.2 (dnd5e.mjs:44018). Then the roll hook (runtime/effects/conditions.mjs) with no target.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const pilots = new Map();
vi.mock("../module/scripts/adapter/summons/pilot.mjs", async original => ({ ...(await original()), pilotOfActor: actor => pilots.get(actor) ?? null }));
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
const { attackConditionsOf } = await import("../module/scripts/adapter/effects/conditions.mjs");
const { registerConditions } = await import("../module/scripts/runtime/effects/conditions.mjs");

const MODERN = { attackDisadvantage: ["poisoned"], physicalAttackDisadvantage: ["heavilyEncumbered"] };
const rules = table => vi.stubGlobal("CONFIG", { DND5E: { statusEffects: {},
  abilities: { str: { type: "physical" }, dex: { type: "physical" }, con: { type: "physical" }, int: { type: "mental" } },
  conditionEffects: Object.fromEntries(Object.entries(table).map(([k, v]) => [k, new Set(v)])) } });

const creature = (statuses, { immune=[], conditions={} }={}) => ({
  name: "creature", statuses: new Set(statuses), system: { traits: { ci: { value: new Set(immune) } }, conditions },
  hasConditionEffect(key) {
    return [...(CONFIG.DND5E.conditionEffects[key] ?? [])].some(prop => {
      const [status, level] = prop.split("-");
      if ( this.system.traits.ci.value.has(status) ) return false;
      return level ? (Number(level) <= this.system.conditions[status]) : this.statuses.has(status);
    });
  }
});
const attack = (actor, ability="str") => ({ type: "attack", actor, ability, item: { name: "weapon", effects: [] } });

beforeEach(() => {
  pilots.clear();
  rules(MODERN);
  vi.stubGlobal("canvas", { ready: false });
  vi.stubGlobal("game", { user: { targets: new Set() }, settings: { get: () => undefined } });
  vi.stubGlobal("foundry", { utils: { setProperty: (object, path, value) => {
    const keys = path.split("."), last = keys.pop();
    keys.reduce((o, k) => (o[k] ??= {}), object)[last] = value;
  } } });
});
afterAll(() => vi.unstubAllGlobals());

describe("the conditions dnd5e lists for attack rolls", () => {
  it("Poisoned: whatever the ability, or without one", () => {
    for ( const ability of ["str", "int", null] ) expect(attackConditionsOf(attack(creature(["poisoned"]), ability))).toEqual(["poisoned"]);
  });
  it("opposites: healthy, immune, another condition, no actor", () => {
    expect(attackConditionsOf(attack(creature([])))).toEqual([]);
    expect(attackConditionsOf(attack(creature(["poisoned"], { immune: ["poisoned"] })))).toEqual([]);
    expect(attackConditionsOf(attack(creature(["deafened"])))).toEqual([]);
    expect(attackConditionsOf(attack(null))).toEqual([]);
  });
  it("Heavily Encumbered: Strength, Dexterity, Constitution; not a mental ability, the roll's own ability first", () => {
    const loaded = creature(["heavilyEncumbered"]);
    for ( const ability of ["str", "dex", "con"] ) expect(attackConditionsOf(attack(loaded, ability))).toEqual(["heavilyEncumbered"]);
    expect(attackConditionsOf(attack(loaded, "int"))).toEqual([]);
    expect(attackConditionsOf(attack(loaded, "str"), "int")).toEqual([]);
    expect(attackConditionsOf(attack(loaded, "int"), "dex")).toEqual(["heavilyEncumbered"]);
  });
  it("Exhaustion: from level 3 with the 2014 rules, never with the 2024 rules", () => {
    const tired = level => attack(creature(["exhaustion"], { conditions: { exhaustion: level } }));
    expect(attackConditionsOf(tired(3))).toEqual([]);
    rules({ ...MODERN, attackDisadvantage: ["poisoned", "exhaustion-3"] });
    expect([2, 3, 5].map(level => attackConditionsOf(tired(level)))).toEqual([[], ["exhaustion"], ["exhaustion"]]);
    expect(attackConditionsOf(attack(creature(["exhaustion", "poisoned"], { conditions: { exhaustion: 2 } })))).toEqual(["poisoned"]);
  });
  it("a status another module joined to dnd5e's table counts", () => {
    rules({ ...MODERN, attackDisadvantage: ["poisoned", "nauseous"] });
    expect(attackConditionsOf(attack(creature(["nauseous"])))).toEqual(["nauseous"]);
  });
  it("an object its caster directs: the caster's Poisoned, not the caster's load", () => {
    const weapon = creature([]);
    pilots.set(weapon, { summoner: creature(["poisoned", "heavilyEncumbered"]) });
    expect(attackConditionsOf(attack(weapon))).toEqual(["poisoned"]);
  });
});

describe("the attack roll with no creature targeted", () => {
  const roll = actor => {
    routes.clear();
    registerConditions();
    const config = { subject: attack(actor), rolls: [{ options: {} }] }, message = {};
    routes.get("dnd5e.preRollAttackV2")[0](config, {}, message);
    return { disadvantage: config.rolls[0].options.disadvantage, reasons: message.data?.flags?.["dnd5e-combat"]?.modifiers?.disadvantage };
  };
  it("Poisoned: Disadvantage, and why", () => {
    expect(roll(creature(["poisoned"]))).toEqual({ disadvantage: true, reasons: [{ who: "attacker", key: "poisoned" }] });
  });
  it("opposite: healthy, nothing added", () => {
    expect(roll(creature([]))).toEqual({ disadvantage: undefined, reasons: undefined });
  });
});
