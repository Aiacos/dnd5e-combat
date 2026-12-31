/**
 * Core#523: the reaches missing from the compendium, by creature — the table, the fix of one attack, and the items of a form.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { MONSTER_REACHES } from "../module/scripts/content/monster-reaches.mjs";
import { reachFixes } from "../module/scripts/core/content/monster-reach.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";

const FEATURE = id => `Compendium.dnd-monster-manual.features.Item.${id}`;
const CREATURE = id => `Compendium.dnd-monster-manual.actors.Actor.${id}`;
const attack = (id, { source=id, reach=null, units="ft", type="weapon" }={}) =>
  ({ _id: id, name: "Attack", type, system: { identifier: "attack", range: { value: null, long: null, reach, units } }, effects: [], _stats: { compendiumSource: FEATURE(source) } });

/** What the fix writes on an attack: the reach, or null when it writes nothing. */
const written = (item, owner) => dataFixPlan(item, reachFixes(MONSTER_REACHES, item, owner)).item["system.range.reach"] ?? null;
const REND = "mmRend0000000000", BITE = "mmBite0000000000";

describe("the table", () => {
  it("names one creature and one item each time, and a reach longer than 5 ft", () => {
    const missing = Object.entries(MONSTER_REACHES).filter(([, v]) => typeof v === "number");
    for ( const key of Object.keys(MONSTER_REACHES) ) expect(key).toMatch(/^[A-Za-z0-9]{16}\.[A-Za-z0-9]{16}$/);
    for ( const [, feet] of missing ) expect([10, 15]).toContain(feet);
    expect(missing).toHaveLength(19);
  });

  it("a wrong reach says which value it replaces, and another one", () => {
    const wrong = Object.values(MONSTER_REACHES).filter(v => typeof v !== "number");
    for ( const v of wrong ) {
      expect(Object.keys(v).sort()).toEqual(["feet", "wrong"]);
      expect(v.wrong).toBeGreaterThan(0);
      expect(v.feet).not.toBe(v.wrong);
    }
    expect(wrong).toHaveLength(6);
  });
});

describe("the fix of an attack", () => {
  it("in the world, the creature is known by its compendium source; in the compendium, by its id", () => {
    expect(written(attack(REND), { source: CREATURE("mmAdultGreenDrag"), id: "worldActor000000" })).toBe(10);
    expect(written(attack(REND), { source: null, id: "mmAdultGreenDrag" })).toBe(10);
    expect(written(attack(REND), { source: "Compendium.dnd5e.actors24.Actor.mmAncientGoldDra", id: "worldActor000000" })).toBe(15);
  });

  it("the same Rend and Bite of another creature stay as they are", () => {
    expect(written(attack(REND), { source: CREATURE("mmYoungGreenDrag"), id: "x" })).toBe(null);
    expect(written(attack(BITE), { source: CREATURE("mmWolf0000000000"), id: "x" })).toBe(null);
    expect(written(attack(BITE), {})).toBe(null);
  });

  it("a reach already there stays, whatever it is", () => {
    for ( const reach of [5, 10, 20, 0] ) expect(written(attack(REND, { reach }), { source: CREATURE("mmAdultGreenDrag") })).toBe(null);
  });

  it("in metres when the item is in metres, nothing in another unit", () => {
    expect(written(attack(REND, { units: "m" }), { source: CREATURE("mmAdultGreenDrag") })).toBe(3);
    expect(written(attack(REND, { units: "m" }), { source: CREATURE("mmAncientBlackDr") })).toBe(4.5);
    expect(written(attack(REND, { units: null }), { source: CREATURE("mmAncientBlackDr") })).toBe(15);
    expect(written(attack(REND, { units: "mi" }), { source: CREATURE("mmAncientBlackDr") })).toBe(null);
  });

  it("an item whose own id is not the one of its source (Dracolich, Bugbear Stalker)", () => {
    expect(written(attack("KVgeVIHhqlrLNLD0", { source: REND }), { source: CREATURE("mmDracolich00000") })).toBe(10);
    expect(written(attack("YFpjAATelvlz5oyb", { source: "phbwepMorningsta" }), { source: CREATURE("mmBugbearStalker") })).toBe(10);
  });

  it("an attack put back on the creature with a new id is known by its source", () => {
    expect(written(attack("newId00000000000", { source: BITE }), { source: CREATURE("mmPitFiend000000") })).toBe(10);
  });

  it("a wrong reach (Kraken, 10 instead of 30): replaced while it is the compendium's, in feet or metres; any other value stays", () => {
    const kraken = { source: CREATURE("mmKraken00000000") }, TENTACLE = "mmTentacle000000";
    expect(written(attack(TENTACLE, { reach: 10 }), kraken)).toBe(30);
    expect(written(attack(TENTACLE, { reach: 3, units: "m" }), kraken)).toBe(9);
    for ( const reach of [null, 5, 20, 30] ) expect(written(attack(TENTACLE, { reach }), kraken)).toBe(null);
    expect(written(attack(TENTACLE, { reach: 10 }), { source: CREATURE("mmRoper0000000000") })).toBe(null);
  });

  it("a reach too long is brought back; the same creature of the other compendium, already right, stays", () => {
    const mimic = { source: "Compendium.dnd5e.actors24.Actor.mmMimic000000000" };
    expect(written(attack("mmPseudopod00000", { reach: 30 }), mimic)).toBe(5);
    expect(written(attack("mmPseudopod00000"), { source: CREATURE("mmMimic000000000") })).toBe(null);
    expect(written(attack("mmTail0000000000", { reach: 15 }), { source: "Compendium.dnd5e.actors24.Actor.mmTyrannosaurusR" })).toBe(null);
  });

  it("only a weapon", () => {
    expect(written(attack(REND, { type: "feat" }), { source: CREATURE("mmAdultGreenDrag") })).toBe(null);
    expect(reachFixes(MONSTER_REACHES, null)).toBe(null);
  });
});

describe("in Foundry", () => {
  let adapter, setting = true;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: { isGM: true }, users: {}, items: [], modules: { get: () => null }, settings: { get: () => setting } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync ??= () => null;
    globalThis.CONFIG ??= { DND5E: {}, specialStatusEffects: {}, queries: {} };
    adapter = await import("../module/scripts/adapter/content/data-fixes.mjs");
  });

  const creature = (id, items) => ({ id, _stats: {}, toObject: () => structuredClone({ _id: id, items }), clone(changes, options) { return { cloned: { changes, options } }; } });

  it("the plan of an embedded attack holds the reach; a world item, which has no creature, has no plan", () => {
    const source = attack(BITE);
    const doc = actor => ({ ...structuredClone(source), documentName: "Item", id: BITE, flags: {}, effects: new Map(), actor, toObject: () => structuredClone(source) });
    expect(adapter.dataFixPlanOf(doc({ id: "world", _stats: { compendiumSource: CREATURE("mmPlesiosaurus00") } })).item).toEqual({ "system.range.reach": 10 });
    expect(adapter.dataFixPlanOf(doc(null))).toBe(null);
  });

  it("the items of a form: the missing reach only, the source untouched", () => {
    const items = [attack(BITE), attack("mmConstrict00000", { reach: 10 }), { _id: "featOfTheDruid00", type: "feat", system: {} }];
    const form = creature("mmGiantConstrict", items);
    const fixed = adapter.withFormReaches(items, form);
    expect(fixed.map(i => i.system.range?.reach)).toEqual([10, 10, undefined]);
    expect(items[0].system.range.reach).toBe(null);
    expect(adapter.withFormReaches(items, creature("mmWolf0000000000", items))).toBe(items);
  });

  it("the creature to transform into: a copy in memory, itself when nothing is missing or when the setting is off", () => {
    const form = creature("mmGiantConstrict", [attack(BITE)]);
    const { cloned } = adapter.formWithReaches(form);
    expect(cloned.changes.items[0].system.range.reach).toBe(10);
    expect(cloned.options).toEqual({ keepId: true, pack: null });
    const wolf = creature("mmWolf0000000000", [attack(BITE)]);
    expect(adapter.formWithReaches(wolf)).toBe(wolf);
    setting = false;
    expect(adapter.formWithReaches(form)).toBe(form);
    setting = true;
  });
});
