import { describe, it, expect } from "vitest";
import { usageCost } from "../module/scripts/core/turn/usage-cost.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { MOMENTS, select, normalize } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { HEROES_OF_FAERUN_F3 } from "../module/scripts/content/heroes-of-faerun-f3.mjs";
import { stateFacts, hasNoSpeed } from "../module/scripts/adapter/engine/facts-turn.mjs";

const FACTS = { "activity.isAttack": true, "damage.hasType": () => true, "usage.cost": () => true, "self.onOwnTurn": true, "source.bloodied": true, "target.allied": true };
const ID = "abcdefghijklmnop";
const problems = entry => validateEntry(entry, { facts: FACTS });

// Lot F3 (Heroes of Faerun feats, boons and items): the pure rules of the new or corrected bricks, with synthetic data.

describe("F3: what a use really cost, for « as part of the Attack action » conditions", () => {
  it("an ordinary attack costs what its activity says", () => {
    expect(usageCost({ cost: "action" })).toBe("action");
    expect(usageCost({ cost: "reaction" })).toBe("reaction");
    expect(usageCost({ cost: "bonus" })).toBe("bonus");
  });
  it("an off-hand attack of the Attack action costs a bonus action", () => {
    expect(usageCost({ cost: "action", offhand: true })).toBe("bonus");
    expect(usageCost({ cost: null, offhand: true })).toBe("bonus");
  });
  it("the Nick mastery makes the off-hand attack part of the Attack action again", () => {
    expect(usageCost({ cost: "action", offhand: true, nick: true })).toBe("action");
  });
  it("an off-hand flag changes nothing for a use that was not an action", () => {
    expect(usageCost({ cost: "reaction", offhand: true })).toBe("reaction");
  });
  it("no known cost stays unknown", () => {
    expect(usageCost()).toBe(null);
    expect(usageCost({ nick: true })).toBe(null);
  });
});

describe("F3: a silent declaration plays without a window, and only where nothing is a choice", () => {
  const use = { type: "use", activity: ID, target: "self", free: true };
  const silent = (extra = {}) => ({ triggers: [{ on: "dealsDamage", free: true, silent: true, do: [use], ...extra }] });

  it("a free use on the creature itself, after damage, is valid", () => {
    expect(problems(silent())).toEqual([]);
  });
  it("it is also valid when another creature drops in sight", () => {
    expect(problems(silent({ on: "seesDrop" }))).toEqual([]);
  });
  it("it needs the declaration to be free", () => {
    expect(problems(silent({ free: undefined })).join()).toMatch(/silent/);
  });
  it("it refuses a moment where the player decides something", () => {
    expect(problems(silent({ on: "isHit" })).join()).toMatch(/silent/);
  });
  it("it refuses a use on another creature or one that is not free", () => {
    expect(problems(silent({ do: [{ ...use, target: "source" }] })).join()).toMatch(/silent/);
    expect(problems(silent({ do: [{ type: "use", activity: ID, target: "self" }] })).join()).toMatch(/silent/);
  });
  it("it refuses anything but the value true", () => {
    expect(problems(silent({ silent: "yes" })).join()).toMatch(/silent/);
  });
});

describe("F3: a creature dropping to 0 near the reactor, seen or not", () => {
  const use = { type: "use", activity: ID, target: "self" };
  it("the moment exists and a declaration may use it with the distance and camp facts", () => {
    expect(MOMENTS.dropsNear).toBeTruthy();
    expect(problems({ triggers: [{ on: "dropsNear", if: { "target.allied": false }, do: [use] }] })).toEqual([]);
  });
  it("it is a different moment from the one that needs sight", () => {
    expect(MOMENTS.seesDrop).toBeTruthy();
    expect(Object.keys(MOMENTS).filter(m => /drop/i.test(m)).sort()).toEqual(["dropsNear", "seesDrop"]);
  });
});

describe("F3: standing up with the Reaction only for a creature that can move", () => {
  it("accepts true, \"moving\" and nothing else", () => {
    expect(problems({ standsWithReaction: true })).toEqual([]);
    expect(problems({ standsWithReaction: "moving" })).toEqual([]);
    expect(problems({ standsWithReaction: "yes" }).join()).toMatch(/standsWithReaction/);
    expect(problems({ standsWithReaction: false }).join()).toMatch(/standsWithReaction/);
  });
});

describe("F3: a ward against conditions from any source", () => {
  it("a ward without creature types is valid, an empty list of types is not", () => {
    expect(problems({ wardsConditions: { statuses: ["charmed", "frightened"] } })).toEqual([]);
    expect(problems({ wardsConditions: { types: ["fiend"], statuses: ["charmed"] } })).toEqual([]);
    expect(problems({ wardsConditions: { types: [], statuses: ["charmed"] } }).join()).toMatch(/wardsConditions/);
    expect(problems({ wardsConditions: { types: ["fiend"] } }).join()).toMatch(/wardsConditions/);
  });
});

describe("F3: a carried light that takes no hand, or shines only while worn", () => {
  const light = extra => ({ carriedLight: { bright: 20, dim: 40, units: "ft", ...extra } });
  it("accepts hands: false and worn: true", () => {
    expect(problems(light({ hands: false }))).toEqual([]);
    expect(problems(light({ hands: false, worn: true }))).toEqual([]);
  });
  it("refuses any other value", () => {
    expect(problems(light({ hands: true })).join()).toMatch(/hands/);
    expect(problems(light({ worn: false })).join()).toMatch(/worn/);
  });
});

describe("F3: a summon that arrives awake", () => {
  const summon = extra => ({ summon: { initiative: "after", vanishesAtZero: true, ...extra } });
  it("accepts wakes: true and refuses anything else", () => {
    expect(problems(summon({ wakes: true }))).toEqual([]);
    expect(problems(summon({ wakes: false })).join()).toMatch(/wakes/);
  });
});

describe("F3: the weapon of a reaction attack, chosen by the player", () => {
  const strike = step => ({ triggers: [{ on: "isHit", do: [{ type: "use", target: "source", weapon: true, ...step }] }] });
  it("accepts choose: true with a weapon attack", () => {
    expect(problems(strike({ choose: true }))).toEqual([]);
  });
  it("refuses it without the weapon attack or with another value", () => {
    expect(problems({ triggers: [{ on: "isHit", do: [{ type: "use", target: "source", activity: ID, choose: true }] }] }).join()).toMatch(/choose/);
    expect(problems(strike({ choose: false })).join()).toMatch(/choose/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The declarations of the lot, read with the facts the Core would give them (synthetic actors): each condition holds where the item's
// text says it does and fails at the opposite.
// ---------------------------------------------------------------------------------------------------------------------------------

const readers = { isBloodied: a => a?.bloodied === true, ownTurn: a => a?.turn === true };
const declared = (identifier, moment) => (CONTENT[identifier].triggers ?? []).map(d => normalize(d)).filter(d => d.on.includes(moment));
const picks = (identifier, moment, facts) => select(declared(identifier, moment), moment, facts).length;

describe("F3: Cold Caster offers the weakening after an attack that dealt Cold", () => {
  const facts = (isAttack, types) => ({ "activity.isAttack": isAttack, "damage.hasType": list => types.some(t => [list].flat().includes(t)) });
  it("opens after an attack roll that dealt Cold, even one added to a weapon's damage", () => {
    expect(picks("cold-caster", "dealsDamage", facts(true, ["cold"]))).toBe(1);
    expect(picks("cold-caster", "dealsDamage", facts(true, ["slashing", "cold"]))).toBe(1);
  });
  it("opens nothing without Cold, or without an attack roll (a save spell)", () => {
    expect(picks("cold-caster", "dealsDamage", facts(true, ["slashing"]))).toBe(0);
    expect(picks("cold-caster", "dealsDamage", facts(false, ["cold"]))).toBe(0);
  });
  it("is free of the Reaction and spends the use of its activity", () => {
    const [d] = declared("cold-caster", "dealsDamage");
    expect(d.free).toBe(true);
    expect(d.do[0]).toMatchObject({ type: "use", activity: "fwB1rhhu4Zad0w5k", target: "source", free: true });
  });
});

describe("F3: Dragonscarred marks the turn after damage dealt by the Attack or Magic action, on the character's own turn", () => {
  const facts = (cost, turn) => ({ ...stateFacts({ self: { turn }, usageCost: cost }, readers) });
  it("places the mark for an action, on its own turn", () => {
    expect(picks("dragonscarred", "dealsDamage", facts("action", true))).toBe(1);
  });
  it("places nothing for an Opportunity Attack, a Bonus Action spell, an unknown cost, or outside its own turn", () => {
    expect(picks("dragonscarred", "dealsDamage", facts("reaction", true))).toBe(0);
    expect(picks("dragonscarred", "dealsDamage", facts("bonus", true))).toBe(0);
    expect(picks("dragonscarred", "dealsDamage", facts(null, true))).toBe(0);
    expect(picks("dragonscarred", "dealsDamage", facts("action", false))).toBe(0);
  });
  it("plays with no window, and Terror is allowed only while the mark is there", () => {
    expect(declared("dragonscarred", "dealsDamage")[0].silent).toBe(true);
    expect(CONTENT.dragonscarred.usageLimits["6C9A5iicR111v7El"].whileEffect).toBe(CONTENT.dragonscarred.dataFixes.find(f => f.create).effect);
  });
});

describe("F3: Advantage while Bloodied (Purple Dragon Commandant)", () => {
  const facts = bloodied => stateFacts({ source: { bloodied } }, readers);
  it("applies at half the Hit Points or fewer, and not above", () => {
    expect(picks("purple-dragon-commandant", "preAttackRoll", facts(true))).toBe(1);
    expect(picks("purple-dragon-commandant", "preAttackRoll", facts(false))).toBe(0);
  });
});

describe("F3: Zhentarim Tactics answers a melee hit from within 5 feet", () => {
  const facts = (melee, feet) => ({ "activity.isMelee": melee, "target.within": range => feet <= range.distance });
  it("offers the Opportunity Attack for a melee hit at 5 feet", () => {
    expect(picks("zhentarim-tactics", "isHit", facts(true, 5))).toBe(1);
  });
  it("offers nothing for a ranged or thrown attack, or from 10 feet away", () => {
    expect(picks("zhentarim-tactics", "isHit", facts(false, 5))).toBe(0);
    expect(picks("zhentarim-tactics", "isHit", facts(true, 10))).toBe(0);
  });
  it("lets the player choose the weapon", () => {
    expect(declared("zhentarim-tactics", "isHit")[0].do[0]).toMatchObject({ weapon: true, choose: true, target: "source" });
  });
});

describe("F3: Boon of Bloodshed", () => {
  it("Killer's Fortune: an enemy dropping in sight places the mark with no window; an ally dropping places nothing", () => {
    expect(picks("boon-of-bloodshed", "seesDrop", { "target.allied": false })).toBe(1);
    expect(picks("boon-of-bloodshed", "seesDrop", { "target.allied": true })).toBe(0);
    expect(declared("boon-of-bloodshed", "seesDrop")[0].silent).toBe(true);
  });
  it("the mark gives Advantage to the next attack roll only, and is spent by it", () => {
    const [d] = declared("boon-of-bloodshed", "preAttackRoll");
    expect(d.do.map(s => s.type)).toEqual(["advantage", "consume"]);
    expect(d.via).toBe("effect");
  });
  it("Power from Pain: once per turn, asked, for an attack roll made while Bloodied", () => {
    const facts = (isAttack, bloodied) => ({ "activity.isAttack": isAttack, ...stateFacts({ source: { bloodied } }, readers) });
    expect(picks("boon-of-bloodshed", "preDamageRoll", facts(true, true))).toBe(1);
    expect(picks("boon-of-bloodshed", "preDamageRoll", facts(true, false))).toBe(0);
    expect(picks("boon-of-bloodshed", "preDamageRoll", facts(false, true))).toBe(0);
    const [d] = declared("boon-of-bloodshed", "preDamageRoll");
    expect(d).toMatchObject({ oncePerTurn: true, ask: true });
    expect(d.do[0]).toMatchObject({ formula: "@prof", damageType: "weapon" });
  });
});

describe("F3: Boon of the Soul Drinker answers an enemy dropping within 120 feet, seen or not", () => {
  const facts = (allied, feet) => ({ "target.allied": allied, "target.within": range => feet <= range.distance });
  it("opens for an enemy at 100 feet", () => {
    expect(picks("boon-of-the-soul-drinker", "dropsNear", facts(false, 100))).toBe(1);
  });
  it("opens nothing for an ally, or an enemy at 130 feet", () => {
    expect(picks("boon-of-the-soul-drinker", "dropsNear", facts(true, 100))).toBe(0);
    expect(picks("boon-of-the-soul-drinker", "dropsNear", facts(false, 130))).toBe(0);
  });
  it("does not wait for sight: it hangs on dropsNear, not seesDrop", () => {
    expect(declared("boon-of-the-soul-drinker", "seesDrop")).toEqual([]);
  });
});

describe("F3: Boon of Fortune's Favor", () => {
  it("rerolls a failed save or concentration roll with the use of its own activity, the new roll kept", () => {
    expect(CONTENT["boon-of-fortunes-favor"].rollBonus).toEqual({ activity: "cxUusaGrqSj5pmFo", on: ["save", "concentration"], reroll: {} });
  });
});

describe("F3: the objects and the creature", () => {
  it("the ring and the cloak take no hand; only the cloak needs to be worn; radii are bright then bright + extra", () => {
    expect(CONTENT["adventurers-ring"].carriedLight).toEqual({ bright: 20, dim: 40, units: "ft", hands: false });
    expect(CONTENT["bright-fungal-cloak"].carriedLight).toEqual({ bright: 5, dim: 10, units: "ft", hands: false, worn: true });
  });
  it("neither burns: no duration, no fuel", () => {
    for ( const id of ["adventurers-ring", "bright-fungal-cloak"] ) expect(Object.keys(CONTENT[id].carriedLight)).not.toEqual(expect.arrayContaining(["burn"]));
  });
  it("Domestic Wonder joins after its owner, vanishes at 0, and wakes", () => {
    expect(CONTENT["domestic-wonder"].summon).toEqual({ initiative: "after", vanishesAtZero: true, wakes: true });
  });
  it("Lordly Resolve: no Speed, no question; wards Charmed and Frightened from any source; ends when the character is Incapacitated", () => {
    const entry = CONTENT["lordly-resolve"];
    expect(entry.standsWithReaction).toBe("moving");
    expect(entry.wardsConditions).toEqual({ statuses: ["charmed", "frightened"] });
    expect(entry.endsWhen).toEqual({ incapacitated: "caster" });
  });
  it("hasNoSpeed reads every movement mode", () => {
    const actor = speeds => ({ system: { attributes: { movement: { speeds } } } });
    expect(hasNoSpeed(actor({ walk: 0, fly: 0, swim: 0 }))).toBe(true);
    expect(hasNoSpeed(actor({ walk: 0, fly: 30 }))).toBe(false);
    expect(hasNoSpeed(actor({ walk: 30 }))).toBe(false);
    expect(hasNoSpeed(null)).toBe(false);
  });
});

describe("F3: the data fixes find what they expect, change it, and leave a hand-made value alone", () => {
  const fixesOf = id => CONTENT[id].dataFixes;
  const done = (source, id) => withDataFixes(source, fixesOf(id)).data;
  it("every list is valid", () => {
    for ( const id of Object.keys(HEROES_OF_FAERUN_F3) ) expect(validateDataFixes(fixesOf(id) ?? [{ path: "system.x", value: 1 }]), id).toEqual([]);
  });
  it("Cold Caster: the effect is created (−1d4 on saves), linked to the activity, which now aims at a creature", () => {
    const source = { system: { activities: { fwB1rhhu4Zad0w5k: { effects: [], target: { affects: { choice: false, type: "" } } } } }, effects: [] };
    const plan = dataFixPlan(source, fixesOf("cold-caster"));
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].system.changes[0]).toMatchObject({ key: "system.bonuses.abilities.save", value: "-1d4" });
    expect(plan.item["system.activities.fwB1rhhu4Zad0w5k.effects"]).toEqual([{ _id: plan.create[0]._id }]);
    expect(plan.item["system.activities.fwB1rhhu4Zad0w5k.target.affects"].type).toBe("creature");
    expect(planIsEmpty(dataFixPlan(done(source, "cold-caster"), fixesOf("cold-caster")))).toBe(true);
  });
  it("Dragonscarred: Charisma is no longer locked, the other abilities stay; a list edited by hand stays", () => {
    const advancement = locked => ({ system: { advancement: { v1EPmPE0rI7wlOYj: { configuration: { locked } } } } });
    const plan = dataFixPlan(advancement(["str", "dex", "int", "wis", "cha"]), fixesOf("dragonscarred"));
    expect(plan.item["system.advancement.v1EPmPE0rI7wlOYj.configuration.locked"]).toEqual(["str", "dex", "int", "wis"]);
    expect(Object.keys(dataFixPlan(advancement(["str"]), fixesOf("dragonscarred")).item).filter(k => k.includes("advancement"))).toEqual([]);
  });
  it("Dragonscarred: the mark effect and the activity that places it are added", () => {
    const plan = dataFixPlan({ system: { activities: {} }, effects: [] }, fixesOf("dragonscarred"));
    expect(plan.create).toHaveLength(1);
    expect(plan.item["system.activities.dasFearsomePower"]).toMatchObject({ type: "utility", target: { affects: { type: "self" } }, effects: [{ _id: plan.create[0]._id }] });
  });
  it("Lordly Resolve: the two immunities become the two save-advantage marks", () => {
    const ci = value => ({ key: "system.traits.ci.value", type: "add", value, _id: `ci${value}` });
    const source = { effects: [{ _id: "FC1005JDR7WAuF0D", system: { changes: [ci("charmed"), ci("frightened")] } }] };
    const [update] = dataFixPlan(source, fixesOf("lordly-resolve")).effects;
    expect(update["system.changes"].map(c => c.key)).toEqual(["flags.dnd5e-combat.saveAdvantage.charmed", "flags.dnd5e-combat.saveAdvantage.frightened"]);
    const byHand = { effects: [{ _id: "FC1005JDR7WAuF0D", system: { changes: [ci("charmed")] } }] };
    expect(planIsEmpty(dataFixPlan(byHand, fixesOf("lordly-resolve")))).toBe(true);
  });
  it("Boon of Bloodshed: Killer's Fortune's effect is switched on", () => {
    const [update] = dataFixPlan({ effects: [{ _id: "ocEMVTgsH9KIajRG", disabled: true }] }, fixesOf("boon-of-bloodshed")).effects;
    expect(update.disabled).toBe(false);
    expect(planIsEmpty(dataFixPlan({ effects: [{ _id: "ocEMVTgsH9KIajRG", disabled: false }] }, fixesOf("boon-of-bloodshed")))).toBe(true);
  });
  it("Boon of Fluid Forms: the proficiencies with gear are kept too", () => {
    const keep = ["mental", "saves", "skills", "languages", "class", "spells", "type", "hp"];
    const source = { system: { activities: { tnz42h5Qh1tTK9dt: { settings: { keep } } } } };
    expect(dataFixPlan(source, fixesOf("boon-of-fluid-forms")).item["system.activities.tnz42h5Qh1tTK9dt.settings.keep"]).toEqual([...keep, "gearProf"]);
    expect(planIsEmpty(dataFixPlan(done(source, "boon-of-fluid-forms"), fixesOf("boon-of-fluid-forms")))).toBe(true);
  });
});

describe("F3: every id the declarations create is a valid 16-character Foundry id", () => {
  const ID = /^[A-Za-z0-9]{16}$/;
  const walk = (value, out=[]) => {
    if ( Array.isArray(value) ) value.forEach(v => walk(v, out));
    else if ( value && (typeof value === "object") ) for ( const [k, v] of Object.entries(value) ) { if ( (k === "_id") && (typeof v === "string") ) out.push(v); walk(v, out); }
    return out;
  };
  it("created effects, their changes and created activities", () => {
    for ( const [identifier, entry] of Object.entries(HEROES_OF_FAERUN_F3) ) {
      for ( const fix of entry.dataFixes ?? [] ) {
        if ( fix.effect && !ID.test(fix.effect) ) throw new Error(`${identifier}: effect id « ${fix.effect} » is not 16 characters`);
        for ( const id of walk(fix.create ?? fix.value) ) if ( !ID.test(id) ) throw new Error(`${identifier}: id « ${id} » is not 16 characters`);
        const activity = String(fix.path ?? "").match(/^system\.activities\.([^.]+)$/)?.[1];
        if ( activity && !ID.test(activity) ) throw new Error(`${identifier}: activity id « ${activity} » is not 16 characters`);
      }
      for ( const id of Object.keys(entry.effectEnds ?? {}) ) expect(id, `${identifier} effectEnds`).toMatch(ID);
    }
  });
});
