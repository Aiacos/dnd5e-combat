/**
 * Arcana Unleashed lot 9, items to decide: d20 windows (Divination Adept, Familiar Friend, Martialist's Quarterstaff, Spellguard),
 * Erupting Spellpower, Detonate, Potion of Tirelessness. The bricks they extend, each with its non-regression case. Synthetic data.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { minThree, weaponStyle, spellSurge, surgeOffered, validateGreatWeaponFighting } from "../module/scripts/core/damage/surge.mjs";
import { burstCaught, burstSaveModes } from "../module/scripts/core/areas/burst.mjs";
import { rollBonusAnswers } from "../module/scripts/core/rolls/reroll.mjs";
import { MOMENTS, PRE_ATTACK_WINDOWS, PRE_SAVE_WINDOWS } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";
import { actionSound } from "../module/scripts/core/table/action-feedback.mjs";

const facts = Object.fromEntries(["activity.id", "activity.isSpell", "activity.school", "source.nearSelf", "self.seesSource", "self.familiarNear",
  "target.nearSelf", "target.isSelf", "self.hasEffect", "target.hasEffect"].map(k => [k, true]));
const v = entry => validateEntry(entry, { facts });

describe("Erupting Spellpower: the spell form of greatWeaponFighting", () => {
  it("min3 on every die of a part, not on dice already modified", () => {
    expect(minThree("8d6")).toBe("8d6min3");
    expect(minThree("2d6 + 1d4 + 3")).toBe("2d6min3 + 1d4min3 + 3");
    expect(minThree("1d8r1")).toBe("1d8r1");
  });

  it("true stays the weapon fighting style; the object is the spell form", () => {
    expect(weaponStyle(true)).toBe(true);
    expect(weaponStyle({ spells: "slot" })).toBe(false);
    expect(spellSurge(true)).toBe(false);
    expect(spellSurge({ spells: "slot", uses: "vVqhSmWBRTawJwTJ" })).toBe(true);
  });

  it("offered for a spell cast with a slot, while a use remains", () => {
    const rule = { spells: "slot", uses: "vVqhSmWBRTawJwTJ", status: "prone" };
    expect(surgeOffered(rule, { isSpell: true, slot: true }, { left: 1 })).toBe(true);
    expect(surgeOffered(rule, { isSpell: true, slot: true }, { left: 0 })).toBe(false);
    expect(surgeOffered(rule, { isSpell: true, slot: false }, { left: 1 })).toBe(false);
    expect(surgeOffered(rule, null, { left: 1 })).toBe(false);
    expect(surgeOffered(true, { isSpell: true, slot: true }, { left: 1 })).toBe(false);
    expect(surgeOffered({ spells: "slot" }, { isSpell: true, slot: true })).toBe(true);
  });

  it("validation: true (non-regression) or the spell form", () => {
    expect(validateGreatWeaponFighting(true)).toEqual([]);
    expect(v({ greatWeaponFighting: true })).toEqual([]);
    expect(v({ greatWeaponFighting: { spells: "slot", uses: "vVqhSmWBRTawJwTJ", status: "prone" } })).toEqual([]);
    expect(v({ greatWeaponFighting: false })).toHaveLength(1);
    expect(v({ greatWeaponFighting: { spells: "any" } })).toHaveLength(1);
    expect(v({ greatWeaponFighting: { spells: "slot", uses: "short" } })).toHaveLength(1);
    expect(v({ greatWeaponFighting: { spells: "slot", extra: 1 } })).toHaveLength(1);
  });

  it("the entry, and the knock-down's sound", () => {
    expect(CONTENT["boon-of-erupting-spellpower"].greatWeaponFighting).toEqual({ spells: "slot", uses: "vVqhSmWBRTawJwTJ", status: "prone" });
    expect(v(CONTENT["boon-of-erupting-spellpower"])).toEqual([]);
    expect(CONTENT["great-weapon-fighting"].greatWeaponFighting).toBe(true);
    expect(actionSound("surge", "success")).toBeTruthy();
  });
});

describe("Detonate: burst without its origin, Disadvantage if the origin fell", () => {
  const rule = { excludesOrigin: true, fallenDisadvantage: true };
  it("the origin left out only with excludesOrigin (non-regression: kept without it)", () => {
    expect(burstCaught(["a", "o", "b"], "o", rule)).toEqual(["a", "b"]);
    expect(burstCaught(["a", "o", "b"], "o", {})).toEqual(["a", "o", "b"]);
  });

  it("Disadvantage for everyone caught when the origin fell, else no mode", () => {
    expect(burstSaveModes(["A", "B"], rule, { fell: true })).toEqual([{ token: "A", mode: "disadvantage" }, { token: "B", mode: "disadvantage" }]);
    expect(burstSaveModes(["A"], rule, { fell: false })).toEqual([]);
    expect(burstSaveModes(["A"], {}, { fell: true })).toEqual([]);
  });

  it("validation of the two options, and the entry", () => {
    const base = { activity: "d6Ijp0rgJgYpV8gc", radius: 60, units: "ft", from: ["gzd1pO9UqWXZQjmv"] };
    expect(v({ burst: base })).toEqual([]);
    expect(v({ burst: { ...base, excludesOrigin: true, fallenDisadvantage: true } })).toEqual([]);
    expect(v({ burst: { ...base, excludesOrigin: "yes" } }).length).toBeGreaterThan(0);
    expect(v({ burst: { activity: "d6Ijp0rgJgYpV8gc", radius: 60, units: "ft", fallenDisadvantage: true } }).length).toBeGreaterThan(0);
    expect(CONTENT.detonate.burst).toMatchObject({ excludesOrigin: true, fallenDisadvantage: true, from: ["gzd1pO9UqWXZQjmv"] });
    expect(v(CONTENT.detonate)).toEqual([]);
  });
});

describe("d20 windows: the moments and the steps they allow", () => {
  it("the attacker's own window and the two windows before a save", () => {
    for ( const m of ["attacks", "allySaves", "enemySaves"] ) expect(MOMENTS[m]).toBeTruthy();
    expect(PRE_ATTACK_WINDOWS).toContain("attacks");
    expect(PRE_SAVE_WINDOWS).toEqual(["allySaves", "enemySaves"]);
  });

  it("advantage with a use reaction before an attack or a save; disadvantage before a save", () => {
    const use = { type: "use", activity: "by2JLzKfAEQAb3Bx" };
    expect(v({ triggers: [{ on: "allyAttacks", do: [use, { type: "advantage" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "attacks", free: true, do: [{ ...use, free: true }, { type: "advantage" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "allySaves", do: [use, { type: "advantage" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "enemySaves", do: [use, { type: "disadvantage" }] }] })).toEqual([]);
    // Non-regression: still the preAttackRoll moment without a use reaction; disadvantage before an attack unchanged.
    expect(v({ triggers: [{ on: "allyAttacks", do: [{ type: "advantage" }] }] })).toEqual(['triggers[0].do: "advantage" requires the preAttackRoll moment']);
    expect(v({ triggers: [{ on: "enemyAttacks", do: [use, { type: "disadvantage" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "preAttackRoll", do: [{ type: "advantage" }] }] })).toEqual([]);
    // Before a save, nothing else than use / advantage / disadvantage.
    expect(v({ triggers: [{ on: "allySaves", do: [use, { type: "bonus", formula: "1d4" }] }] }).length).toBeGreaterThan(0);
  });

  it("reroll: keep \"lower\" is its one option", () => {
    const use = { type: "use", activity: "qV9PCczh8BQfHtag" };
    expect(v({ triggers: [{ on: "allyIsHit", do: [use, { type: "reroll", keep: "lower" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "allyIsHit", do: [use, { type: "reroll" }] }] })).toEqual([]);
    expect(v({ triggers: [{ on: "allyIsHit", do: [use, { type: "reroll", keep: "higher" }] }] })).toHaveLength(1);
  });
});

describe("Divination Adept, Familiar Friend, Spellguard, Martialist's Quarterstaff", () => {
  it("Prescient Intervention: Advantage for an ally, Disadvantage for an enemy, before an attack or a save, within 60 feet in sight", () => {
    const entry = CONTENT["divination-adept"];
    expect(entry.afterCast).toEqual({ regain: true, school: "div", slot: true });
    expect(entry.triggers.map(d => [d.on, d.do[1].type])).toEqual([["allyAttacks", "advantage"], ["enemyAttacks", "disadvantage"],
      ["allySaves", "advantage"], ["enemySaves", "disadvantage"]]);
    for ( const d of entry.triggers ) {
      expect(d.do[0]).toEqual({ type: "use", activity: "by2JLzKfAEQAb3Bx", target: "source" });
      expect(d.if).toEqual({ "source.nearSelf": { distance: 60, units: "ft" }, "self.seesSource": true });
    }
    expect(v(entry)).toEqual([]);
  });

  it("rollAdvantage: uses and proficient are opt-in (non-regression: { on, if } unchanged)", () => {
    expect(v({ rollAdvantage: { on: ["save"], if: { "self.hasEffect": "x" } } })).toEqual([]);
    expect(v({ rollAdvantage: { on: ["check"], proficient: true, uses: "kZXZPVtaZFN11gvM" } })).toEqual([]);
    expect(v({ rollAdvantage: { on: ["check"], proficient: false } })).toHaveLength(1);
    expect(v({ rollAdvantage: { on: ["check"], uses: "nope" } })).toHaveLength(1);
    expect(CONTENT["familiar-friend"].rollAdvantage).toEqual({ on: ["check"], proficient: true, uses: "kZXZPVtaZFN11gvM",
      if: { "self.familiarNear": { distance: 5, units: "ft" } } });
    expect(v(CONTENT["familiar-friend"])).toEqual([]);
  });

  it("rollBonus.others.allies: an ally's roll only, never the bearer's own (non-regression without it)", () => {
    const allies = { on: ["save"], others: { range: 5, units: "ft", allies: true } };
    expect(rollBonusAnswers(allies, { helping: true })).toBe(true);
    expect(rollBonusAnswers(allies, { helping: false })).toBe(false);
    const omens = { on: ["save"], others: { range: 30, units: "ft" } };
    expect(rollBonusAnswers(omens, { helping: false })).toBe(true);
    expect(rollBonusAnswers(omens, { helping: true })).toBe(true);
    expect(v({ rollBonus: { activity: "qV9PCczh8BQfHtag", on: ["save"], luck: true, others: { range: 5, units: "ft", allies: false } } })).toHaveLength(1);
  });

  it("Defensive Divination: a hit on an ally rerolled, the lower stands; an ally's failed save against magic rerolled", () => {
    const entry = CONTENT["defensive-divination"];
    expect(entry.triggers[0]).toEqual({ on: "allyIsHit", if: { "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false },
      do: [{ type: "use", activity: "qV9PCczh8BQfHtag" }, { type: "reroll", keep: "lower" }] });
    expect(entry.rollBonus).toEqual({ activity: "qV9PCczh8BQfHtag", on: ["save"], luck: true, magic: true, others: { range: 5, units: "ft", allies: true } });
    expect(v(entry)).toEqual([]);
  });

  it("Trip: the activity and the mark are added, the own window gives Advantage, a hit while marked offers the save", () => {
    const entry = CONTENT["martialists-quarterstaff"];
    expect(v(entry)).toEqual([]);
    const plan = dataFixPlan({ system: { properties: ["foc", "mgc", "ver"], activities: {} }, effects: [] }, entry.dataFixes);
    expect(plan.create.map(e => [e._id, e.name])).toEqual([["dasMartialTripMk", "Trip"]]);
    const trip = plan.item["system.activities.dasMartialTrip00"];
    expect(trip).toMatchObject({ type: "utility", effects: [{ _id: "dasMartialTripMk" }] });
    expect(trip.consumption.targets).toEqual([{ type: "itemUses", value: "1", target: "", scaling: {} }]);
    expect(entry.effectEnds).toEqual({ dasMartialTripMk: "currentTurnEnd" });
    expect(entry.triggers[0]).toMatchObject({ on: "attacks", do: [{ type: "use", activity: "dasMartialTrip00", target: "self", free: true }, { type: "advantage" }] });
    expect(entry.triggers[1]).toMatchObject({ on: "attackHits",
      do: [{ type: "use", activity: "26xBb5chqoRcepbZ", target: "source", free: true, consume: false }] });
  });
});

describe("Potion of Tirelessness: the item's identifier kept on its effect", () => {
  let factsFor, stampOriginIdentifier;
  const docs = new Map();
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.canvas = null;
    globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
    await import("../module/scripts/adapter/monsters/running-water.mjs");
    ({ factsFor, stampOriginIdentifier } = await import("../module/scripts/adapter/engine/facts.mjs"));
  });

  const drinker = { uuid: "Actor.drinker", name: "Drinker", appliedEffects: [], effects: [], items: [] };
  const potion = { documentName: "Item", uuid: "Actor.drinker.Item.potion", type: "consumable", name: "Potion of Tirelessness",
    actor: drinker, system: { identifier: "potion-of-tirelessness" }, flags: {}, effects: [] };

  it("stamped at creation on an actor, from any item (§888), not on a concentration effect", () => {
    docs.set(potion.uuid, potion);
    const updates = [];
    const effect = { parent: { documentName: "Actor" }, origin: potion.uuid, system: { origin: { item: potion.uuid } }, flags: {},
      _stats: {}, updateSource: u => updates.push(u) };
    expect(stampOriginIdentifier(effect)).toEqual({ id: "potion-of-tirelessness", actor: "Actor.drinker" });
    expect(updates).toEqual([{ "flags.dnd5e-combat.originIdentifier": { id: "potion-of-tirelessness", actor: "Actor.drinker" } }]);
    // Not on an item's own effect.
    expect(stampOriginIdentifier({ ...effect, parent: { documentName: "Item" } })).toBeNull();
    const feat = { ...potion, uuid: "Actor.drinker.Item.feat", type: "feat" };
    docs.set(feat.uuid, feat);
    const fromFeat = { ...effect, origin: feat.uuid, system: { origin: { item: feat.uuid } } };
    expect(stampOriginIdentifier(fromFeat)).toEqual({ id: "potion-of-tirelessness", actor: "Actor.drinker" });
    // §616: the caster's concentration effect does not carry the rules of the target.
    expect(stampOriginIdentifier({ ...fromFeat, statuses: new Set(["concentrating"]) })).toBeNull();
  });

  it("target.hasEffect still holds once the potion is gone; nothing without the stamp", () => {
    docs.delete(potion.uuid);
    const target = { ...drinker, appliedEffects: [{ origin: potion.uuid, system: { origin: { item: potion.uuid } }, statuses: new Set(),
      disabled: false, isSuppressed: false, _stats: {}, getFlag: () => undefined,
      flags: { "dnd5e-combat": { originIdentifier: { id: "potion-of-tirelessness", actor: "Actor.drinker" } } } }] };
    expect(factsFor({ source: drinker, target })["target.hasEffect"]("potion-of-tirelessness")).toBe(true);
    expect(factsFor({ source: drinker, target })["target.hasEffect"]("other-potion")).toBe(false);
    const bare = { ...drinker, appliedEffects: [{ ...target.appliedEffects[0], flags: {} }] };
    expect(factsFor({ source: drinker, target: bare })["target.hasEffect"]("potion-of-tirelessness")).toBe(false);
  });

  it("the familiar fact is a known fact", () => {
    expect(typeof factsFor({ self: drinker })["self.familiarNear"]).toBe("function");
    expect(factsFor({ self: drinker })["self.familiarNear"]({ distance: 5, units: "ft" })).toBe(false);
  });
});
