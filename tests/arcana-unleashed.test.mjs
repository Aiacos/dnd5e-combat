import { describe, it, expect } from "vitest";
import { validateSources, validateTable, validateEntry } from "../module/scripts/core/content/content.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { ARCANA_UNLEASHED } from "../module/scripts/content/arcana-unleashed.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { CONTENT, ENTRY_TABLES } from "../module/scripts/content/index.mjs";
import { afterCastRules, afterCastAction, scalingFor, healBonusFor, validateAfterCast } from "../module/scripts/core/spells/after-cast.mjs";
import { onSummonRules, summonMatches } from "../module/scripts/core/summons/on-summon.mjs";
import { hasEvasion } from "../module/scripts/core/effects/conditions.mjs";
import { exhaustionAfterFailure } from "../module/scripts/core/health/hp-moments.mjs";
import { savesToCast, failureFor, validateSpellFailure } from "../module/scripts/core/spells/spell-failure.mjs";
import { lowerSaveOffered, validateLowersSave } from "../module/scripts/core/rolls/lowers-save.mjs";
import { takesDash } from "../module/scripts/core/turn/turn.mjs";
import { missHolds, deflectTargets } from "../module/scripts/core/attack/deflect.mjs";
import { withdrawCells } from "../module/scripts/core/spells/flee.mjs";
import { dataBringsDifficultTerrain } from "../module/scripts/core/areas/area.mjs";
import { actionSound } from "../module/scripts/core/table/action-feedback.mjs";
import { disadvantagedByType, CREATURE_TYPES } from "../module/scripts/core/engine/eligibility.mjs";
import { holds } from "../module/scripts/core/engine/triggers.mjs";

/** The Arcana Unleashed entries of the shipped sources: every document id of the module starts with "aun". */
const ARCANA_SOURCES = Object.fromEntries(Object.entries(SOURCE_IDENTIFIERS).filter(([key]) => key.startsWith("aun")));

/** The facts this module's conditions read (adapter/engine/facts.mjs; tests/content.test.mjs checks the whole table against the full list). */
const facts = Object.fromEntries(["activity.isSpell", "activity.school", "activity.classSpell", "activity.id", "activity.type", "target.hasStatus",
  "target.immuneTo", "target.hasFeature", "target.hasEffect", "target.creatureType", "target.sizeAtMost", "activity.hasProperty", "activity.isMelee", "target.within", "target.seesSource",
  "source.nearSelf", "self.seesSource", "self.familiarNear", "target.nearSelf", "target.isSelf", "self.hasEffect", "source.creatureType", "source.summonedByTarget", "source.hasEffectFromTargetOrSummon"].map(k => [k, true]));

describe("Arcana Unleashed module: groundwork (lot 0)", () => {
  it("its table is one of the shipped entry tables", () => {
    expect(ENTRY_TABLES).toContain(ARCANA_UNLEASHED);
  });

  it("three additions: Master Transmuter's Panacea, the piloted Illusory Dragon, Mage's Manacle's reach", () => {
    expect(CONTENT["master-transmuter"]).toEqual({ cures: ["poisoned", "petrified"], curesOn: "Rjy8ZFJwwAu7F7LO" });
    expect(ARCANA_SOURCES.aunIllusoryDralw).toBe("au-illusory-dragon");
    expect(CONTENT["au-illusory-dragon"].summon.pilot).toEqual({ cost: "bonus", distance: 60, units: "ft", onCast: "use" });
    expect(CONTENT["mages-manacle"].targets.unaffectedIf.any).toHaveLength(2);
  });

  it("pins 15 spells, 9 origin feats, 32 magic items and 12 creature abilities to a valid identifier", () => {
    expect(validateSources(ARCANA_SOURCES)).toEqual([]);
    const keys = Object.keys(ARCANA_SOURCES);
    expect(keys.filter(k => k.includes(".")).length).toBe(12);
    expect(keys.filter(k => !k.includes(".")).length).toBe(15 + 9 + 32);
  });

  it("the Darkenbeast's Shadow Stalker no longer borrows the shipped Hide-only `shadow-stealth`", () => {
    expect(ARCANA_SOURCES["aunDarkenbeast00.DcD9P8cmiN1nYq23"]).toBe("shadow-stalker");
    expect(CONTENT["shadow-stalker"]).toBeUndefined();
  });

  it("no pinned identifier falls on a rule written for something else", () => {
    // An identifier that already has an entry, not written in this module's table, would be a collision with another book's item.
    const own = new Set(Object.keys(ARCANA_UNLEASHED));
    const taken = Object.values(ARCANA_SOURCES).filter(id => (id in CONTENT) && !own.has(id));
    expect(taken).toEqual([]);
  });
});

/** A change as the module ships it (1.0.2). */
const shippedChange = (key, type, value) => ({ key, type, value, phase: "initial", _id: "CHuzx1GEdFlMEQY5", conditions: "{}", replacement: "", priority: null });

describe("Arcana Unleashed module: what the data plays wrong (lot 1)", () => {
  it("every entry is valid content, and its data fixes reach the shipped table", () => {
    expect(validateTable(ARCANA_UNLEASHED, { facts })).toEqual([]);
    for ( const [id, entry] of Object.entries(ARCANA_UNLEASHED) ) {
      if ( !entry.dataFixes ) continue;
      expect(validateDataFixes(entry.dataFixes), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
  });

  it("Uncertain Footing halves the Speed instead of adding half of it", () => {
    const spell = { system: {}, effects: [{ _id: "AnCCtvz0Cgz1YOrj",
      system: { changes: [shippedChange("system.attributes.movement.multiplier", "add", 0.5)] } }] };
    const plan = dataFixPlan(spell, CONTENT["uncertain-footing"].dataFixes);
    expect(plan.effects).toHaveLength(1);
    expect(plan.effects[0]["system.changes"])
      .toEqual([expect.objectContaining({ key: "system.attributes.movement.multiplier", type: "multiply", value: 0.5 })]);
    // Edited by hand (another value): left alone.
    spell.effects[0].system.changes[0].value = 0.25;
    expect(planIsEmpty(dataFixPlan(spell, CONTENT["uncertain-footing"].dataFixes))).toBe(true);
  });

  it("Zone of Amicability: casting places its effect, no longer a disabled passive one", () => {
    const spell = { system: { activities: { pqmJKh0aNpDcsNW3: { effects: [] } } },
      effects: [{ _id: "xMfVFUtbWjFfsElv", transfer: true, disabled: true }] };
    const plan = dataFixPlan(spell, CONTENT["zone-of-amicability"].dataFixes);
    expect(plan.item).toEqual({ "system.activities.pqmJKh0aNpDcsNW3.effects": [{ _id: "xMfVFUtbWjFfsElv" }] });
    expect(plan.effects).toEqual([{ _id: "xMfVFUtbWjFfsElv", transfer: false, disabled: false }]);
  });

  it("Grave Ground: its data brings the difficult terrain, the engine adds no second one (bench C5)", () => {
    expect(dataBringsDifficultTerrain([{ type: "difficultTerrain" }])).toBe(true);
    expect(dataBringsDifficultTerrain([{ type: "applyActiveEffect" }])).toBe(false);
    expect(dataBringsDifficultTerrain(undefined)).toBe(false);
    expect(dataBringsDifficultTerrain(new Set([{ type: "difficultTerrain" }]))).toBe(true);
  });

  it("Lightning Ring: its Emanation is posed at the cast, its line is instantaneous (bench C5)", () => {
    const spell = { system: { activities: { Yhx2AFaGBY6MwU7K: { target: { prompt: false } },
      shTMZl9XHsTOkcmx: { duration: { units: "inst", override: false } } } } };
    expect(dataFixPlan(spell, CONTENT["lightning-ring"].dataFixes).item).toEqual({ "system.activities.Yhx2AFaGBY6MwU7K.target.prompt": true,
      "system.activities.shTMZl9XHsTOkcmx.duration.override": true });
    spell.system.activities.Yhx2AFaGBY6MwU7K.target.prompt = true;
    spell.system.activities.shTMZl9XHsTOkcmx.duration.override = true;
    expect(planIsEmpty(dataFixPlan(spell, CONTENT["lightning-ring"].dataFixes))).toBe(true);
  });

  it("Power Word Pain: damage always, its effect only at 100 Hit Points or fewer, on the casting activity only", () => {
    const tiers = CONTENT["power-word-pain"].hpTiers;
    expect(tiers.every(t => t.activities?.includes("ac0OI2jWxjQy6Rji"))).toBe(true);
    expect(tiers[0]).toEqual({ atMost: 100, activities: ["ac0OI2jWxjQy6Rji"] });
    expect(tiers[1].effects).toEqual([]);
    expect(tiers[1].damage).toBeUndefined();
  });

  it("Bursting Shot is no longer centred on the archer; Seeking Shot costs no action", () => {
    const burst = { system: { activities: { "3fRAWcVNR3YF3G69": { range: { units: "self" } } } } };
    expect(dataFixPlan(burst, CONTENT["bursting-shot"].dataFixes).item).toEqual({ "system.activities.3fRAWcVNR3YF3G69.range.units": "any" });
    const seeking = { system: { activities: { Bfjr6gQxrMknU9yG: { activation: { type: "action" } } } } };
    expect(dataFixPlan(seeking, CONTENT["seeking-shot"].dataFixes).item).toEqual({ "system.activities.Bfjr6gQxrMknU9yG.activation.type": "" });
  });

  it("Focused Strike: the missing effect is created, imposes Disadvantage against the monk's spells, ends at their next turn", () => {
    const feature = { system: { activities: { DCYlRpcNDDCrxSY0: { effects: [{ _id: "5tmVtEA1YGthZBlb" }] } } }, effects: [] };
    const plan = dataFixPlan(feature, CONTENT["focused-strike"].dataFixes);
    expect(plan.create.map(e => e._id)).toEqual(["5tmVtEA1YGthZBlb"]);
    expect(plan.create[0].transfer).toBe(false);
    expect(CONTENT["focused-strike"].spellSaveDisadvantage).toBe("5tmVtEA1YGthZBlb");
    expect(CONTENT["focused-strike"].effectEnds).toEqual({ "5tmVtEA1YGthZBlb": "casterTurnStart" });
    // Not created twice.
    expect(planIsEmpty(dataFixPlan({ ...feature, effects: [{ _id: "5tmVtEA1YGthZBlb" }] }, CONTENT["focused-strike"].dataFixes))).toBe(true);
  });

  it("the new key `spellSaveDisadvantage` takes one effect id", () => {
    expect(validateEntry({ spellSaveDisadvantage: "5tmVtEA1YGthZBlb" })).toEqual([]);
    expect(validateEntry({ spellSaveDisadvantage: "short" }).length).toBeGreaterThan(0);
  });

  it("Spell Subterfuge gets uses from an ability modifier instead of 0", () => {
    const plan = dataFixPlan({ system: { uses: { max: "0" } } }, CONTENT["spell-subterfuge"].dataFixes);
    expect(plan.item["system.uses.max"]).toMatch(/@abilities\.int\.mod/);
  });

  it("Potions of Dragon's Breath: drinking places a one-minute effect of that colour, the breath needs it", () => {
    const colours = ["black", "blue", "green", "red", "white"];
    const ids = new Set();
    for ( const colour of colours ) {
      const entry = CONTENT[`potion-of-dragons-breath-${colour}`];
      const effect = entry.usageLimits.V4OMFWFYLCNKjQp0.whileEffect;
      ids.add(effect);
      const potion = { system: { activities: { sro7HJpSckaMT4SR: { effects: [] }, V4OMFWFYLCNKjQp0: {} } }, effects: [] };
      const plan = dataFixPlan(potion, entry.dataFixes);
      expect(plan.create).toEqual([expect.objectContaining({ _id: effect, transfer: false, duration: { value: 1, units: "minutes" } })]);
      expect(plan.item).toEqual({ "system.activities.sro7HJpSckaMT4SR.effects": [{ _id: effect }] });
    }
    expect(ids.size).toBe(colours.length);
  });

  it("Mage Breaker, Namer's Needle, Staff of the Lost", () => {
    expect(CONTENT["mage-breaker"]).toMatchObject({ concentrationBreaker: "item", dropsEffects: ["zyLTMfmrrP8ceB7Q"] });
    expect(CONTENT["namers-needle"].savedEffects).toEqual(["oLg9Mqd8qOPet8yA"]);
    const staff = { system: { damage: { base: { types: [], number: 1, denomination: 6 } } } };
    expect(dataFixPlan(staff, CONTENT["staff-of-the-lost"].dataFixes).item).toEqual({ "system.damage.base.types": ["bludgeoning"] });
  });

  it("Martialist's Quarterstaff loses its permanent Thrown, on a PC and on an NPC", () => {
    // Lot 9 adds the Trip activity and its mark (tests/arcana-lot9-d20.test.mjs): the property fixes alone here.
    const fixes = CONTENT["martialists-quarterstaff"].dataFixes.filter(f => f.path === "system.properties");
    expect(dataFixPlan({ system: { properties: ["foc", "mgc", "thr", "ver"] } }, fixes).item).toEqual({ "system.properties": ["foc", "mgc", "ver"] });
    expect(dataFixPlan({ system: { properties: ["foc", "mgc", "thr", "ver", "gear"] } }, fixes).item)
      .toEqual({ "system.properties": ["foc", "mgc", "ver", "gear"] });
    expect(planIsEmpty(dataFixPlan({ system: { properties: ["foc", "mgc", "ver"] } }, fixes))).toBe(true);
  });

  it("Go to Ground halves the damage of the hit, as Toxic Escape", () => {
    expect(CONTENT["go-to-ground"].triggers)
      .toEqual([{ on: "isHit", do: [{ type: "use", activity: "EHT0Ar5z5r6afDOu" }, { type: "halve" }] }]);
  });

  it("the Celestial Vestige's Pact Bond gets the effect of the three other vestiges, under its own identifier", () => {
    expect(ARCANA_SOURCES["aunCelestialVest.aunPactBond00000"]).toBe("celestial-pact-bond");
    const plan = dataFixPlan({ system: {}, effects: [] }, CONTENT["celestial-pact-bond"].dataFixes);
    expect(plan.create).toHaveLength(1);
    expect(plan.create[0].transfer).toBe(true);
    expect(plan.create[0].system.changes.map(c => c.key))
      .toEqual(["system.rolls.ability.check.proficiency", "system.rolls.ability.save.proficiency"]);
    // The shared `pact-bond` of the other three vestiges is untouched.
    expect(CONTENT["pact-bond"]).toBeUndefined();
  });
});

/** The repeated save at the end of the bearer's turn, through the effect the activity placed. */
const resave = extra => ({ on: "endOfTurn", via: "effect", ...extra, do: [{ type: "resave" }] });
/** An Arcane Shot option as declared: paid with an Arcane Shot use, an attack that fires ammunition, once per turn across the options. */
const shot = save => ({ pays: "arcane-shot", save, ammunition: true, oncePerTurn: "arcane-shot" });

/** Lot 2: one declaration per element, on the Core's existing keys. */
const LOT_2 = [
  ["uncertain-footing", { triggers: [resave()] }],
  ["power-word-pain", { triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", ability: "con" }] }] }],
  ["inflict-doubt", { triggers: [resave()] }],
  ["fractured-awareness", { triggers: [resave()] }],
  ["entrancing-mirrors", { triggers: [resave()] }],
  ["festering-blast", { triggers: [
    { on: "startOfTurn", via: "effect", fromEffect: "VSYf8zZcRZmPMPcI", do: [{ type: "damage", to: "bearer", activity: "RsCrFQCmliHaBpsa" }] },
    resave({ fromEffect: "VSYf8zZcRZmPMPcI" })] }],
  ["vision-of-elapsing-eons", { triggers: [resave({ fromEffect: "aZLt7tuRmlrHcqgx" })],
    actionEnds: { aZLt7tuRmlrHcqgx: { by: "other", verb: "wake" } } }],
  ["disruptive-tune", { triggers: [{ on: "failedSave", do: [{ type: "breakConcentration" }] }] }],
  ["wail-of-the-banshee", { hpTiers: [{ atMost: 50, damage: false, statuses: ["dead"] }, {}],
    targets: { unaffectedIf: { "target.hasStatus": "deafened" } } }],
  ["lightning-ring", { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "Yhx2AFaGBY6MwU7K" }] }],
    dataFixes: [{ path: "system.activities.Yhx2AFaGBY6MwU7K.target.prompt", from: false, value: true },
      { path: "system.activities.shTMZl9XHsTOkcmx.duration.override", from: false, value: true }] }],
  ["aura-of-evasion", { aura: { whileActive: true, includeSelf: true, affects: "ally", radius: 30, units: "ft", effect: "C0XlEAeomui5ugVN" },
    evasion: "effect" }],
  ["enervation", { tether: { attack: "Wz1G6ehApCxRIGxV", activity: "nBroxslQNb4EYmwW", range: { value: 60, units: "ft" } },
    atTurnStart: { activity: "nBroxslQNb4EYmwW" }, endsWhen: { unaffected: "failedSave" }, lifesteal: { damageType: "necrotic", fraction: 0.5 } }],
  ["summon-plant", { summon: { initiative: "after", vanishesAtZero: true } }],
  ["summon-dinosaur", { summon: { initiative: "after", vanishesAtZero: true } }],
  ["negative-energy-flood", { targetedSummon: true, targets: { unaffectedIf: { any: [
    { "activity.type": "save", "target.creatureType": "undead" },
    { "activity.type": "heal", not: { "target.creatureType": "undead" } }] } } }],
  ["catnap", { actionEnds: { f3Jeh6DvzX1HEpFL: { by: "other", verb: "wake" } }, triggers: [{ on: "isDamaged", via: "effect", do: [{ type: "remove" }] }] }],
  ["banishing-shot", { hitRider: shot("GapxhFx9rRDVJx6N"), banishes: ["ntOgCY2MQYnFamTw"] }],
  ["beguiling-shot", { hitRider: shot("P0uGMIBD8jkL3KHH"), chosenOrigin: { distance: 30, units: "ft" },
    breaksOnOrigin: { on: ["attack", "damage", "forcesSave"], against: "bearer" } }],
  ["enfeebling-shot", { hitRider: shot("pTMUeFzrvQANbp3t") }],
  ["grasping-shot", { hitRider: shot("mobpmrt8tFt5gDPp"), actionEnds: { "4Jp3GPgCrdWibAr0": { by: "bearer", roll: "check" } },
    endsWhen: { reused: true } }],
  ["shadow-shot", { hitRider: shot("sCVI6TttohLcAngc") }],
  ["masterful-shots", { triggers: [{ on: "isMissed", if: { "target.seesSource": true },
    do: [{ type: "use", activity: "mtTbIrpj3QeIsFPL" }, { type: "withdraw", fraction: 0.5 }, { type: "strike", attack: "ranged" }] }] }],
  ["hypnotic-presence", { triggers: [{ on: "isDamaged", via: "effect", fromEffect: "zLMsPn4iL2ErHfkb", do: [{ type: "remove" }] }],
    endsWhen: { apart: { distance: 10, units: "ft" }, unperceived: true } }],
  ["necromancy-spellbook", { summon: { initiative: "own", familiar: true } }],
  ["grave-power", { ignoresResistance: { types: ["necrotic"], if: { "activity.classSpell": "wizard" } } }],
  ["vestige-companion", { summon: { initiative: "after", replaces: true, vanishesAtZero: true, vanishesWithCaster: true } }],
  ["mystic-fighting-style", { spellsInAttack: { maxLevel: 0, class: "sorcerer" } }],
  ["arcane-overload", { triggers: [{ on: "preDamageRoll", oncePerCast: true, ask: { uses: "nxDZvcsS6wIcEVXJ" },
    if: { "activity.isSpell": true, "activity.school": "evo" }, do: [{ type: "damage", formula: "@prof", damageType: "weapon" }] }] }],
  ["arcane-omens", { rollBonus: { activity: "MBWXpknHLq8lJqfW", on: ["save"], others: { range: 30, units: "ft" } } }],
  ["transmuted-anatomy", { rollBonus: { activity: "7xhPWk70XHRpFMlp", on: ["save"], abilities: ["con"] } }],
  ["portal-jumper", { usageLimits: { Fc2kkq313ZM4xd7K: { oncePerTurn: true } } }],
  ["bellows-of-strangulation", { triggers: [resave()] }],
  ["diamond-staff", { hitRider: { pays: "diamond-staff", cost: 2, save: "Z9F6LU9LgiiCdB2m", item: "diamond-staff", melee: true } }],
  ["dissuader", { triggers: [{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "4ONLGaqWtXgAdhUH" }] },
    { on: "failedSave", if: { "activity.id": "KvHAPfJlexViNI2O" }, do: [{ type: "move", mode: "push", distance: 30, units: "ft", upTo: true }] }],
    onApproach: { activity: "KvHAPfJlexViNI2O", distance: 5, units: "ft" } }],
  ["blossom-rod", { actionEnds: { twZvAYRkNW9k9Qnb: { by: "other", verb: "wake" } },
    triggers: [{ on: "isDamaged", via: "effect", fromEffect: "twZvAYRkNW9k9Qnb", do: [{ type: "remove" }] }] }],
  ["frightening-appearance", { triggers: [{ on: "failedSave", do: [{ type: "disarm" }] },
    { on: "endOfTurn", via: "effect", fromEffect: "JF2964X94UBJOuZ5", do: [{ type: "resave", unlessSeesOrigin: true }] }] }],
  ["superior-magic-resistance", { saveAdvantage: ["magic"],
    triggers: [{ on: "preAttackRoll", defends: true, if: { "activity.isSpell": true }, do: [{ type: "disadvantage" }] }] }],
  ["banishing-blast", { banishes: ["ultNxraIdpobsS2r"] }],
  ["overwhelming-radiance", { saveDisadvantageFor: ["undead"] }],
  ["magic-binding-chains", { noSpells: true }],
  ["recuperative-teleport", { teleport: { activity: "OKgvnqHKGFdxGbGX", then: "icCchVlCMFtRBHLr" } }],
  ["divine-power", { cures: ["blinded", "deafened", "poisoned"], curesOn: "RgLGwyjSIVJY9JkJ" }]
];

describe("Arcana Unleashed module: declarations on existing bricks (lot 2)", () => {
  it("every entry is valid content, each one alone too", () => {
    expect(validateTable(ARCANA_UNLEASHED, { facts })).toEqual([]);
    for ( const [id] of LOT_2 ) expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
  });

  it.each(LOT_2)("%s", (id, expected) => {
    expect(CONTENT[id]).toMatchObject(expected);
  });

  it("each lot 2 identifier is a source pin of the module, or an entry of its own table", () => {
    const pinned = new Set(Object.values(ARCANA_SOURCES));
    for ( const [id] of LOT_2 ) expect(pinned.has(id) || (id in ARCANA_UNLEASHED), id).toBe(true);
  });

  it("the Blossom Rod's sleep spares whoever magic can't put to sleep, as Sleep does", () => {
    const sleepless = CONTENT["blossom-rod"].targets.unaffectedIf.any;
    expect(sleepless).toEqual(expect.arrayContaining([{ "target.immuneTo": "exhaustion" }, { "target.hasFeature": "trance" }]));
  });

  it("Negative Energy Flood: the save spares an Undead, the Temporary Hit Points anything else, the summon no one", () => {
    const entry = CONTENT["negative-energy-flood"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    const unaffected = (type, creatureType) => holds(entry.targets.unaffectedIf, { "activity.type": type, "target.creatureType": creatureType });
    expect(unaffected("save", "undead")).toBe(true);
    expect(unaffected("save", "humanoid")).toBe(false);
    expect(unaffected("heal", "undead")).toBe(false);
    expect(unaffected("heal", "humanoid")).toBe(true);
    for ( const creatureType of ["undead", "humanoid"] ) expect(unaffected("summon", creatureType)).toBe(false);
    // No activity or effect id in the rule: it holds on a copy of the spell brought by another tool.
    expect(JSON.stringify(entry.targets)).not.toMatch(/[A-Za-z0-9]{16}/);
  });
});

/** A cast as adapter/spells/after-cast.mjs describes it: a 2nd-level spell of one action, with a slot, on the caster's turn. */
const cast = (school, more={}) => ({ isSpell: true, school, level: 2, slot: true, castTime: "action", does: [], ownTurn: true, ...more });
/** What each rule of an item does for a cast ("offer", "play", "regain" or null). */
const actionsFor = (id, c) => afterCastRules(CONTENT[id].afterCast).map(r => afterCastAction(r, c));

/** Lot 3: after casting one's own spell (`afterCast`), one declaration per element. */
const LOT_3 = [
  ["modify-magic", { activity: "ZR5vb5qEtDJMKLE6", target: "spellTarget" }],
  ["dispelling-recovery", { activity: "bEenmR1UsBlHEDBf", slot: true, does: ["heal", "cure"], target: "spellTarget" }],
  ["necromancy-spellbook", { activity: "pay6yoSHjWKNaGrI", school: "nec", slot: true, target: "creature", creatureTypes: ["undead"], scaling: "slot" }],
  ["instinctive-charm", { regain: true, school: "enc", slot: true }],
  ["spell-subterfuge", { activity: "royV4grZQK516z6j", slot: true, castTime: "action" }],
  ["arcane-artist", { activity: "A0knmPb3QQHbFO5C", school: "ill", target: "creature" }],
  ["abjuration-adept", { activity: "fnMTCyaHQHia4qsV", school: "abj", slot: true, target: "creature", scaling: "slot" }],
  ["divination-adept", { regain: true, school: "div", slot: true }],
  ["necromancy-adept", { activity: ["Jfp93ByzrF0FbARE", "ZQY4aoUzOWHsJ6Bc"], school: "nec", slot: true, healBonus: "slot" }],
  ["transmutation-adept", { activity: "BmtWEXRxnysWQCYy", school: "trs", slot: true, ownTurn: true, scaling: "slot" }]
];

describe("Arcana Unleashed module: after casting one's own spell (lot 3)", () => {
  it("every entry is valid content", () => {
    expect(validateTable(ARCANA_UNLEASHED, { facts })).toEqual([]);
    for ( const [id] of LOT_3 ) expect(validateEntry(CONTENT[id], { facts }), id).toEqual([]);
  });

  it.each(LOT_3)("%s", (id, rule) => {
    expect(CONTENT[id].afterCast).toEqual(rule);
  });

  it("Modify Magic: offered after any spell, on one of its targets (Channel Divinity is the activity's cost)", () => {
    expect(actionsFor("modify-magic", cast("evo", { level: 0, slot: false }))).toEqual(["offer"]);
  });

  it("Dispelling Recovery: only after a spell with a slot that heals or ends a condition", () => {
    expect(actionsFor("dispelling-recovery", cast("abj", { does: ["heal"] }))).toEqual(["offer"]);
    expect(actionsFor("dispelling-recovery", cast("abj", { does: ["cure"] }))).toEqual(["offer"]);
    expect(actionsFor("dispelling-recovery", cast("evo"))).toEqual([null]);
    expect(actionsFor("dispelling-recovery", cast("evo", { does: ["heal"], level: 0, slot: false }))).toEqual([null]);
  });

  it("Undead Vitality: Necromancy with a slot, at the slot's level (@scaling = 3 at level 3)", () => {
    expect(actionsFor("necromancy-spellbook", cast("nec"))).toEqual(["offer"]);
    expect(actionsFor("necromancy-spellbook", cast("evo"))).toEqual([null]);
    expect(scalingFor(CONTENT["necromancy-spellbook"].afterCast, cast("nec", { level: 3 }))).toBe(2);
    // Its familiar stays declared (lot 2).
    expect(CONTENT["necromancy-spellbook"].summon).toEqual({ initiative: "own", familiar: true });
  });

  it("Instinctive Charm and Divination Adept regain their use after a spell of their school with a slot", () => {
    expect(actionsFor("instinctive-charm", cast("enc"))).toEqual(["regain"]);
    expect(actionsFor("instinctive-charm", cast("enc", { level: 0, slot: false }))).toEqual([null]);
    expect(actionsFor("divination-adept", cast("div"))).toEqual(["regain"]);
    expect(actionsFor("divination-adept", cast("enc"))).toEqual([null]);
  });

  it("Spell Subterfuge: after a one-action spell with a slot; its Bonus Action Dashes and Hides", () => {
    expect(actionsFor("spell-subterfuge", cast("ill"))).toEqual(["offer"]);
    expect(actionsFor("spell-subterfuge", cast("ill", { castTime: "bonus" }))).toEqual([null]);
    expect(CONTENT["spell-subterfuge"].basicActions).toEqual({ royV4grZQK516z6j: ["dash", "hide"] });
    expect(CONTENT["spell-subterfuge"].dataFixes).toHaveLength(1);
  });

  it("Arcane Artist: after an Illusion spell, cantrips included", () => {
    expect(actionsFor("arcane-artist", cast("ill", { level: 0, slot: false }))).toEqual(["offer"]);
    expect(actionsFor("arcane-artist", cast("enc"))).toEqual([null]);
  });

  it("Abjuration, Necromancy, Transmutation Adept: their school, with a slot; Transmutation on the caster's turn only", () => {
    expect(actionsFor("abjuration-adept", cast("abj"))).toEqual(["offer"]);
    expect(scalingFor(CONTENT["abjuration-adept"].afterCast, cast("abj", { level: 4 }))).toBe(3);
    expect(actionsFor("necromancy-adept", cast("nec"))).toEqual(["offer"]);
    expect(actionsFor("transmutation-adept", cast("trs"))).toEqual(["offer"]);
    expect(actionsFor("transmutation-adept", cast("trs", { ownTurn: false }))).toEqual([null]);
  });
});

describe("Arcana Unleashed module: summons and familiars (lot 4)", () => {
  /** A summon as adapter/spells/after-cast.mjs `summonCastOf` describes it: a Conjuration spell cast with a slot. */
  const summon = (school, more={}) => ({ isSpell: true, school, level: 3, slot: true, castTime: "action", does: ["summon"], ownTurn: true, ...more });

  it("Battle Familiar: its own Initiative, one at a time, gone at 0 Hit Points or with its caster", () => {
    expect(CONTENT["battle-familiar"].summon).toEqual({ initiative: "own", replaces: true, vanishesAtZero: true, vanishesWithCaster: true });
    expect(validateEntry(ARCANA_UNLEASHED["battle-familiar"], { facts })).toEqual([]);
  });

  it("Durable Summons: its healing on each creature a Conjuration spell with a slot summons, ending with the Temporary Hit Points", () => {
    const rules = onSummonRules(CONTENT["durable-summons"].onSummon);
    expect(rules).toEqual([{ activity: "DtYfx2U0H0qg3kz1", school: "con", slot: true }]);
    expect(summonMatches(rules[0], summon("con"))).toBe(true);
    expect(summonMatches(rules[0], summon("nec"))).toBe(false);
    expect(summonMatches(rules[0], summon("con", { slot: false }))).toBe(false);
    expect(CONTENT["durable-summons"].endsWhen).toEqual({ tempHpGone: true });
    expect(validateEntry(ARCANA_UNLEASHED["durable-summons"], { facts })).toEqual([]);
  });

  it("Elemental Familiar: Energy Pulse knocks Prone only a Medium or smaller creature", () => {
    expect(CONTENT["elemental-familiar"].effectsIf).toEqual({ "target.sizeAtMost": "med" });
    expect(validateEntry(ARCANA_UNLEASHED["elemental-familiar"], { facts })).toEqual([]);
  });
});

describe("Arcana Unleashed module: d20 windows and concentration (lot 5)", () => {
  const valid = id => expect(validateEntry(ARCANA_UNLEASHED[id], { facts }), id).toEqual([]);

  it("Lucky Foot: a reroll on a natural 1, check or save", () => {
    expect(CONTENT["lucky-foot"].rollBonus).toEqual({ activity: "0OM65R2LfmOAeqKx", on: ["check", "save"], reroll: { natural: 1 }, destroys: true });
    valid("lucky-foot");
  });

  it("Keyholes Dagger: a missed attack with the dagger, rerolled", () => {
    expect(CONTENT["keyholes-dagger"].rollBonus).toEqual({ activity: "qfmc0Sg3JfofU8f4", on: ["attack"], reroll: {}, withItem: true });
    valid("keyholes-dagger");
  });

  it("Moment of Prescience: a failed d20 test becomes a 20", () => {
    expect(CONTENT["moment-of-prescience"].rollBonus.reroll).toEqual({ sets: 20 });
    expect(CONTENT["moment-of-prescience"].rollBonus.on).toEqual(["attack", "check", "save"]);
    valid("moment-of-prescience");
  });

  it("Reweave Fate: another creature's reroll with Advantage within 60 feet, then the Temporary Hit Points", () => {
    expect(CONTENT["reweave-fate"].rollBonus).toEqual({ activity: "hdtTKLPgZ5afXwZ1", on: ["attack", "check", "save"],
      reroll: { advantage: true }, others: { range: 60, units: "ft" }, then: "lBoe8BJsaaF3iNPQ" });
    valid("reweave-fate");
  });

  it("Indomitable Teleport: offered after Indomitable's successful reroll", () => {
    expect(CONTENT["indomitable-teleport"].afterRollBonus).toEqual({ item: "indomitable", activity: "Qxkm4V8hWyaPedUk" });
    expect(CONTENT["indomitable"].rollBonus.reroll).toBeTruthy();
    valid("indomitable-teleport");
  });

  it("Arcane Omens: its own failed save, or a creature's within 30 feet", () => {
    expect(CONTENT["arcane-omens"].rollBonus.others).toEqual({ range: 30, units: "ft" });
    valid("arcane-omens");
  });

  it("Spell Resistant: a failed save against magic only", () => {
    expect(CONTENT["spell-resistant"].rollBonus).toEqual({ activity: "3hHMWJwBlFk01osh", on: ["save"], magic: true });
    valid("spell-resistant");
  });

  it("Ring of Dedicated Focus: a die after a failed Concentration save", () => {
    expect(CONTENT["ring-of-dedicated-focus"].rollBonus).toEqual({ activity: "htzz9YEvVe8r1c94", on: ["concentration"] });
    valid("ring-of-dedicated-focus");
  });

  it("Scholar's Anchoring Bangle: a failed Concentration save succeeds instead", () => {
    expect(CONTENT["scholars-anchoring-bangle"].rollBonus).toEqual({ activity: "FWKcXIQmN0TqolAD", on: ["concentration"], succeed: true });
    valid("scholars-anchoring-bangle");
  });

  it("Boon of the Iron Mind: damage breaks no concentration", () => {
    expect(CONTENT["boon-of-the-iron-mind"].keepsConcentration).toBe(true);
    valid("boon-of-the-iron-mind");
  });

  it("Focused Conjuration: damage breaks no concentration on a Conjuration spell", () => {
    expect(CONTENT["focused-conjuration"].keepsConcentration).toEqual({ school: "con" });
    valid("focused-conjuration");
  });

  it("Conjuration Adept: the effect of the raised ability, while concentrating on a Conjuration spell", () => {
    const rules = CONTENT["conjuration-adept"].effectWhile;
    expect(Object.values(rules).map(r => r.if.boosted)).toEqual(["int", "wis", "cha"]);
    expect(Object.values(rules).every(r => r.if.concentratingOn.includes("con"))).toBe(true);
    valid("conjuration-adept");
  });
});

describe("Arcana Unleashed module: ammunition and spell components (lot 6)", () => {
  const valid = id => expect(validateEntry(ARCANA_UNLEASHED[id], { facts }), id).toEqual([]);
  const pieces = ["arrow", "bolt", "bullet-sling", "bullet-firearm", "needle"];

  it("Arcane Shot options: an attack that fires ammunition, one mark per turn shared by the options", () => {
    for ( const id of ["banishing-shot", "beguiling-shot", "enfeebling-shot", "grasping-shot", "shadow-shot"] ) {
      const rider = CONTENT[id].hitRider;
      expect(rider, id).toMatchObject({ pays: "arcane-shot", ammunition: true, oncePerTurn: "arcane-shot" });
      expect(rider.weapons, id).toBeUndefined();
      valid(id);
    }
  });

  it("Undead Thralls on Animate Dead: the spell keeps its profiles, their counts 3 + 2 per level (bench V3)", () => {
    const fixes = CONTENT["animate-dead"].dataFixes;
    expect(fixes).toHaveLength(1);
    const [fix] = fixes;
    expect(fix.effectSource).toBe("WyUCK5w0TSWq7i7N");
    expect(() => JSON.parse(fix.from[0].value)).toThrow();
    // No whole-array override (Foundry V14 does not parse it): one count per profile.
    expect(fix.value.map(c => [c._id, c.key, c.type, c.value])).toEqual([
      ["PV2hVc5dtRXKLe0X", "activities[summon].profiles.0.count", "override", "3 + @scaling.increase * 2"],
      ["dasThrallsCount1", "activities[summon].profiles.1.count", "override", "3 + @scaling.increase * 2"],
      ["fac2h4juQ87upznL", "activities[summon].bonuses.hp", "add", "@abilities.int.mod + floor(@classes.wizard.levels / 2)"],
      ["gfacPbTwdB3GP2JP", "activities[summon].bonuses.attackDamage", "add", "max(@abilities.int.mod,1)[necrotic]"]]);
    // The summons brick still gives the Player's Handbook profiles (no count of their own) their formula.
    expect(CONTENT["animate-dead"].summon.chooseCount).toBe("@item.level * 2 - 5");
    valid("animate-dead");
  });

  it("Ever-Ready Shot: no entry, the module's ModifyItem recovery gives the Initiative use (a DAS rule doubled it, bench V4)", () => {
    expect(CONTENT["ever-ready-shot"]).toBeUndefined();
  });

  for ( const piece of pieces ) {
    it(`Dispelling Ammunition (${piece}): on a hit that wounds, spells of level 3 or lower end, no check beyond`, () => {
      const id = `dispelling-ammunition-${piece}`;
      expect(CONTENT[id].ammunitionHit).toEqual({ activity: "RzZlVb6EX2tbSZsN", wounds: true });
      expect(CONTENT[id].dispel).toEqual({ upTo: 3, beyond: "none" });
      valid(id);
    });

    it(`Goading Ammunition (${piece}): its save on the creature hit, then no Reactions`, () => {
      const id = `goading-ammunition-${piece}`;
      expect(CONTENT[id].ammunitionHit).toEqual({ activity: "ZmDXxcujlFLeb3de" });
      expect(CONTENT[id].noReactions).toBe(true);
      valid(id);
    });
  }

  it("Enchantment Adept: Enchantment spells cast with a slot, without components", () => {
    expect(CONTENT["enchantment-adept"].spellComponents).toEqual({ waive: ["vocal", "somatic", "material"], school: "enc", slot: true });
    valid("enchantment-adept");
  });

  it("Illusion Adept: Illusion spells cast with a slot, without components", () => {
    expect(CONTENT["illusion-adept"].spellComponents).toEqual({ waive: ["vocal", "somatic", "material"], school: "ill", slot: true });
    valid("illusion-adept");
  });

  it("Spell Duelist's Trophy: no Somatic component for a spell cast with a slot", () => {
    expect(CONTENT["spell-duelists-trophy"].spellComponents).toEqual({ waive: ["somatic"], slot: true });
    valid("spell-duelists-trophy");
  });

  it("Keyholes Dagger: each weapon form (25 enchantment profiles) ends at the start of the wielder's next turn", () => {
    const ends = CONTENT["keyholes-dagger"].effectEnds;
    expect(Object.keys(ends)).toHaveLength(25);
    expect(Object.keys(ends).every(id => /^[a-zA-Z0-9]{10}REMOTE$/.test(id))).toBe(true);
    expect(new Set(Object.values(ends))).toEqual(new Set(["casterTurnStart"]));
    expect(CONTENT["keyholes-dagger"].rollBonus.withItem).toBe(true);
    valid("keyholes-dagger");
  });

  for ( const school of ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"] ) {
    it(`Mastered ${school}: the level 1 spell of Rote Casting, at will and without components`, () => {
      expect(CONTENT[`mastered-${school}`].spellComponents).toEqual({ waive: ["vocal", "somatic", "material"], granted: "dmBX0iiHGU3WSvLT",
        atWill: true, costly: true });
      valid(`mastered-${school}`);
    });
  }
});

describe("Arcana Unleashed module: moves and areas (lot 7)", () => {
  const valid = id => expect(validateEntry(ARCANA_UNLEASHED[id], { facts }), id).toEqual([]);

  it("Benign Transposition (subclass): both activities, a teleport swap with a creature at most Medium", () => {
    expect(CONTENT["benign-transposition"].swapPlaces).toEqual({ activity: ["XGlCM8g2WBOVrBsa", "X0xlrwpdQWfBfJTv"], teleport: true, maxSize: "med" });
    valid("benign-transposition");
  });

  it("Benign Transposition (Conjurer Archmage): its pinned identifier, a teleport swap, no size limit", () => {
    expect(SOURCE_IDENTIFIERS["aunConjurerArchm.IrxKBDlaxHMHyHMP"]).toBe("aun-benign-transposition");
    expect(CONTENT["aun-benign-transposition"].swapPlaces).toEqual({ activity: "FM1jx9iCe8ufCsfg", teleport: true });
    valid("aun-benign-transposition");
  });

  it("Fiendish Swap (Fiendish and generic Vestige): a teleport swap, Healing Touch's cure kept", () => {
    expect(CONTENT["divine-power"].swapPlaces).toEqual({ activity: "5PvwWn8gYFEYvlRb", teleport: true });
    expect(CONTENT["divine-power"].curesOn).toBe("RgLGwyjSIVJY9JkJ");
    valid("divine-power");
  });

  it("Portal Jumper: once per turn, and 15 feet of movement", () => {
    expect(CONTENT["portal-jumper"].usageLimits.Fc2kkq313ZM4xd7K).toEqual({ oncePerTurn: true, movement: { distance: 15, units: "ft" } });
    valid("portal-jumper");
  });

  it("Grave Ground: difficult terrain for enemies only, the save again on entering and at turn end, one area across its squares", () => {
    const entry = CONTENT["grave-ground"];
    expect(entry.difficultTerrain).toEqual({ enemiesOnly: true });
    expect(entry.zoneGroup).toBe(true);
    expect(entry.triggers).toEqual([{ on: ["enter", "turnEnd"], do: [{ type: "replay", activity: "jwIXpaU9TwBpzu84" }] }]);
    valid("grave-ground");
  });
});

describe("Arcana Unleashed module: Exhaustion, moments, damage (lot 8)", () => {
  const valid = id => expect(validateEntry(ARCANA_UNLEASHED[id], { facts }), id).toEqual([]);

  it("Iron Body: no Exhaustion gained under the spell", () => {
    expect(CONTENT["iron-body"].locksExhaustion).toBe(true);
    valid("iron-body");
  });

  it("Grave Power: Arcane Recovery removes one level of Exhaustion, necrotic Resistance still ignored", () => {
    expect(CONTENT["grave-power"].exhaustionOnUse).toEqual({ item: "arcane-recovery" });
    expect(CONTENT["grave-power"].ignoresResistance.types).toEqual(["necrotic"]);
    valid("grave-power");
  });

  it("Harvest Undead: its Reaction when the wizard becomes Bloodied", () => {
    expect(CONTENT["harvest-undead"].triggers).toEqual([{ on: "becomesBloodied", do: [{ type: "use", activity: "yNLxr1dWbnuQfz7Z", target: "self" }] }]);
    valid("harvest-undead");
  });

  it("Curving Shot: after an ammunition attack misses, a Bonus Action, the attack again within 60 feet", () => {
    const [d] = CONTENT["curving-shot"].triggers;
    expect(d).toMatchObject({ on: "attackMisses", free: true, if: { "activity.hasProperty": "amm" } });
    expect(d.do).toEqual([{ type: "use", activity: "TKCw9zTHRTkIqnAB", cost: "bonus" }, { type: "retarget", within: 60, units: "ft" }]);
    valid("curving-shot");
  });

  it("Piercing Shot and Seeking Shot: the weapon's damage in their save", () => {
    expect(CONTENT["piercing-shot"].weaponDamage).toEqual({ activity: "4T2fd50VRxYAoUdm", ammunition: true });
    expect(CONTENT["seeking-shot"].weaponDamage).toEqual({ activity: "Bfjr6gQxrMknU9yG", ammunition: true });
    expect(CONTENT["seeking-shot"].dataFixes).toHaveLength(1);
    valid("piercing-shot");
    valid("seeking-shot");
  });

  it("Spell Duelist's Trophy: Dispelling Touch offered on a melee spell attack hit, components rule kept", () => {
    const [d] = CONTENT["spell-duelists-trophy"].triggers;
    expect(d).toMatchObject({ on: "attackHits", free: true, if: { "activity.isSpell": true, "activity.isMelee": true } });
    expect(d.do).toEqual([{ type: "use", activity: "7gtG4FmzNdUmm5JY", target: "source", free: true }]);
    expect(CONTENT["spell-duelists-trophy"].spellComponents).toEqual({ waive: ["somatic"], slot: true });
    valid("spell-duelists-trophy");
  });

  it("Blood Amulet: a charge offered when the wearer deals damage, the save on the creature damaged", () => {
    expect(CONTENT["blood-amulet"].triggers).toEqual([{ on: "dealsDamage", free: true,
      do: [{ type: "use", activity: "6YuTh2XgNq7F2fpA", target: "source", free: true }] }]);
    valid("blood-amulet");
  });
});

describe("Arcana Unleashed module: sculpting, Help, bastions (lot 9)", () => {
  const valid = id => expect(validateEntry(ARCANA_UNLEASHED[id], { facts }), id).toEqual([]);

  it("Evocation Sculptor: the archmage and five creatures spared by its area spells, any school", () => {
    expect(CONTENT["evocation-sculptor"].sculptSpells).toEqual({ school: null, count: 5, self: true, area: true });
    valid("evocation-sculptor");
  });

  it("Boon Companions' Bands: the other wearer spared by an area spell or feature", () => {
    expect(CONTENT["boon-companions-bands"].sculptSpells).toEqual({ school: null, area: true, features: true, bonded: true });
    valid("boon-companions-bands");
  });

  it("Arcane Artist: its activity gives Heroic Inspiration, still offered after an Illusion spell", () => {
    expect(CONTENT["arcane-artist"].givesInspiration).toEqual({ activity: "A0knmPb3QQHbFO5C" });
    expect(CONTENT["arcane-artist"].afterCast).toMatchObject({ activity: "A0knmPb3QQHbFO5C", school: "ill" });
    valid("arcane-artist");
  });

  it("Arcane Safeguard: Sheltering Aid offered to the ally the wearer helps", () => {
    expect(CONTENT["arcane-safeguard"].triggers).toEqual([{ on: "helpsCheck", free: true,
      do: [{ type: "use", activity: "Byu4B3HZFwd56nuW", target: "source", free: true }] }]);
    valid("arcane-safeguard");
  });

  it("Arcane Undertaker: Understanding of Death gives its user Heroic Inspiration", () => {
    expect(CONTENT["arcane-undertaker"].givesInspiration).toEqual({ activity: "tTJUeXT9SioiENdC", self: true });
    valid("arcane-undertaker");
  });

  it("Heist Planning Chamber: the six Advantage effects last 7 days", () => {
    const d = CONTENT["heist-planning-chamber"].effectDurations;
    expect(Object.keys(d)).toHaveLength(6);
    for ( const v of Object.values(d) ) expect(v).toEqual({ seconds: 604800 });
    valid("heist-planning-chamber");
  });
});

describe("Arcana Unleashed module: zones and auras (family 2)", () => {
  it("Zone of Amicability: its d20 floor of 10 holds only for the skills of the Influence action (a dnd5e 6.1 change condition)", () => {
    const shipped = { key: "check", type: "dnd5e.minimum", value: 10, phase: "initial", _id: "0PD5nhnGmBpLzTxq", conditions: "{}",
      replacement: "", priority: null };
    const spell = { system: { activities: { pqmJKh0aNpDcsNW3: { effects: [{ _id: "xMfVFUtbWjFfsElv" }] } } },
      effects: [{ _id: "xMfVFUtbWjFfsElv", transfer: false, disabled: false, system: { changes: [shipped] } }] };
    const plan = dataFixPlan(spell, CONTENT["zone-of-amicability"].dataFixes);
    const [fixed] = plan.effects[0]["system.changes"];
    expect(fixed).toMatchObject({ key: "check", type: "dnd5e.minimum", value: 10, _id: "0PD5nhnGmBpLzTxq" });
    expect(JSON.parse(fixed.conditions)).toEqual({ k: "roll.skill", o: "in", v: ["dec", "itm", "prf", "per", "ani"] });
    // Applied once: the fixed change is left alone; one edited by hand (another value) too.
    spell.effects[0].system.changes = [fixed];
    expect(planIsEmpty(dataFixPlan(spell, CONTENT["zone-of-amicability"].dataFixes))).toBe(true);
    spell.effects[0].system.changes = [{ ...shipped, value: 12 }];
    expect(planIsEmpty(dataFixPlan(spell, CONTENT["zone-of-amicability"].dataFixes))).toBe(true);
  });

  it("Evasion: from an owned item (`true`) or from an effect an `evasion: \"effect\"` item placed, never while Incapacitated", () => {
    expect(hasEvasion({ items: [true] })).toBe(true);
    expect(hasEvasion({ effects: ["effect"] })).toBe(true);
    // The spell on the caster's sheet does not give it: only its effect, or the aura copy, does.
    expect(hasEvasion({ items: ["effect"] })).toBe(false);
    expect(hasEvasion({ effects: [true] })).toBe(false);
    expect(hasEvasion({ items: [undefined], effects: [undefined] })).toBe(false);
    expect(hasEvasion({ statuses: ["stunned"], effects: ["effect"] })).toBe(false);
    expect(hasEvasion({ statuses: ["incapacitated"], items: [true] })).toBe(false);
    expect(hasEvasion()).toBe(false);
  });

  it("`evasion` takes true or \"effect\"", () => {
    expect(validateEntry({ evasion: true })).toEqual([]);
    expect(validateEntry({ evasion: "effect" })).toEqual([]);
    expect(validateEntry({ evasion: "any" }).length).toBeGreaterThan(0);
    expect(validateEntry({ evasion: false }).length).toBeGreaterThan(0);
  });

  it("`onApproach` takes an activity id and a distance (units optional)", () => {
    expect(validateEntry({ onApproach: { activity: "KvHAPfJlexViNI2O", distance: 5 } })).toEqual([]);
    expect(validateEntry({ onApproach: { activity: "KvHAPfJlexViNI2O", distance: 5, units: "ft" } })).toEqual([]);
    expect(validateEntry({ onApproach: { activity: "short", distance: 5 } }).length).toBeGreaterThan(0);
    expect(validateEntry({ onApproach: { activity: "KvHAPfJlexViNI2O", distance: 0 } }).length).toBeGreaterThan(0);
    expect(validateEntry({ onApproach: { activity: "KvHAPfJlexViNI2O", distance: 5, within: 5 } }).length).toBeGreaterThan(0);
    expect(validateEntry({ onApproach: true }).length).toBeGreaterThan(0);
  });

  it("Dissuader, Repel: its Emanation is posed on the bearer (the 5-foot range of the data is the trigger's)", () => {
    const staff = { system: { activities: { KvHAPfJlexViNI2O: { range: { units: "ft", override: true, special: "", value: "5" } } } } };
    const plan = dataFixPlan(staff, CONTENT.dissuader.dataFixes);
    expect(plan.item).toEqual({ "system.activities.KvHAPfJlexViNI2O.range": { units: "self", override: true, special: "" } });
    staff.system.activities.KvHAPfJlexViNI2O.range = { units: "self", override: true, special: "", value: "5" };
    expect(planIsEmpty(dataFixPlan(staff, CONTENT.dissuader.dataFixes))).toBe(true);
  });

  it("no comment of the module's table leaves these three for a later lot", async () => {
    const fs = await import("node:fs");
    const lines = fs.readFileSync(new URL("../module/scripts/content/arcana-unleashed.mjs", import.meta.url), "utf8").split(/\r?\n/);
    for ( const name of ["zone-of-amicability", "aura-of-evasion", "dissuader"] ) {
      const at = lines.findIndex(l => l.startsWith(`  "${name}":`));
      let start = at;
      while ( lines[start - 1]?.trim().startsWith("//") ) start--;
      expect(lines.slice(start, at).join(" "), name).not.toMatch(/later lot/);
    }
  });
});

describe("Arcana Unleashed module: saves and Exhaustion (family 3)", () => {
  it("Vision of Elapsing Eons: its repeated save adds one level of Exhaustion on a failure", () => {
    const [trigger] = CONTENT["vision-of-elapsing-eons"].triggers;
    expect(trigger).toMatchObject({ on: "endOfTurn", via: "effect", fromEffect: "aZLt7tuRmlrHcqgx", do: [{ type: "resave", exhaustion: 1 }] });
    expect(validateEntry(CONTENT["vision-of-elapsing-eons"], { facts })).toEqual([]);
  });

  it("`resave.exhaustion` takes an integer from 1 to 6", () => {
    const entry = n => ({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", exhaustion: n }] }] });
    expect(validateEntry(entry(1))).toEqual([]);
    expect(validateEntry(entry(6))).toEqual([]);
    for ( const bad of [0, 7, 1.5, "1", true] ) expect(validateEntry(entry(bad)).length, String(bad)).toBeGreaterThan(0);
  });

  it("the Exhaustion after a failure: added, never above the last level", () => {
    expect(exhaustionAfterFailure(0, 1)).toBe(1);
    expect(exhaustionAfterFailure(2, 2)).toBe(4);
    expect(exhaustionAfterFailure(5, 1)).toBe(6);
    expect(exhaustionAfterFailure(6, 1)).toBe(6);
    expect(exhaustionAfterFailure(5, 3, 6)).toBe(6);
    expect(exhaustionAfterFailure(undefined, 1)).toBe(1);
    expect(exhaustionAfterFailure(3, 0)).toBe(3);
  });

  it("Power Word Pain: a Constitution save to cast a spell (`spellFailure.save`)", () => {
    expect(CONTENT["power-word-pain"].spellFailure).toEqual({ save: "con" });
    // #333: the repeated save names no effect id, so it holds on a copy of the spell whose effect has another id.
    expect(CONTENT["power-word-pain"].triggers).toEqual([{ on: "endOfTurn", via: "effect", do: [{ type: "resave", ability: "con" }] }]);
    expect(validateEntry(CONTENT["power-word-pain"], { facts })).toEqual([]);
  });

  it("`spellFailure` takes a chance or a save, not both, not neither", () => {
    expect(validateSpellFailure({ save: "con" })).toEqual([]);
    expect(validateSpellFailure({ save: "wis", component: "somatic" })).toEqual([]);
    expect(validateSpellFailure({ chance: 25, component: "somatic" })).toEqual([]);
    expect(validateSpellFailure({ save: "luck" }).length).toBeGreaterThan(0);
    expect(validateSpellFailure({ chance: 25, save: "con" }).length).toBeGreaterThan(0);
    expect(validateSpellFailure({ component: "somatic" }).length).toBeGreaterThan(0);
    expect(validateSpellFailure({ save: "con", dc: 15 }).length).toBeGreaterThan(0);
    expect(validateEntry({ spellFailure: { save: "con" } })).toEqual([]);
  });

  it("the saves to cast: one per spell (highest DC), its component respected, none without a DC; the d100 ignores them", () => {
    const pain = { save: "con", dc: 15, name: "Power Word Pain" };
    expect(savesToCast([pain], ["vocal"])).toEqual([pain]);
    expect(savesToCast([pain, { ...pain, dc: 17 }], [])).toEqual([{ ...pain, dc: 17 }]);
    expect(savesToCast([pain, { save: "wis", dc: 13, name: "Other" }], [])).toHaveLength(2);
    expect(savesToCast([{ ...pain, component: "somatic" }], ["vocal"])).toEqual([]);
    expect(savesToCast([{ ...pain, dc: NaN }], [])).toEqual([]);
    expect(savesToCast([{ chance: 25, name: "Slow" }], [])).toEqual([]);
    expect(failureFor([pain], [])).toBeNull();
    expect(failureFor([pain, { chance: 25, name: "Slow" }], [])).toMatchObject({ chance: 25 });
  });

  it("Modify Magic, Tenacious Spell: its activity lowers a successful save against the cleric's spell (`lowersSave`)", () => {
    expect(CONTENT["modify-magic"].lowersSave).toEqual({ activity: "1zzz89hBFGmH3XRl" });
    expect(CONTENT["modify-magic"].afterCast).toMatchObject({ activity: "ZR5vb5qEtDJMKLE6" });
    expect(validateEntry(CONTENT["modify-magic"], { facts })).toEqual([]);
  });

  it("`lowersSave` takes an activity id only", () => {
    const isId = v => (typeof v === "string") && /^[A-Za-z0-9]{16}$/.test(v);
    expect(validateLowersSave({ activity: "1zzz89hBFGmH3XRl" }, "", isId)).toEqual([]);
    expect(validateLowersSave({ activity: "short" }, "", isId).length).toBeGreaterThan(0);
    expect(validateLowersSave({ activity: "1zzz89hBFGmH3XRl", formula: "1d6" }, "", isId).length).toBeGreaterThan(0);
    expect(validateLowersSave(true, "", isId).length).toBeGreaterThan(0);
    expect(validateEntry({ lowersSave: { activity: "short" } }).length).toBeGreaterThan(0);
  });

  it("the lowering is offered on a success against a spell, seen, first save only, once per cast", () => {
    const base = { succeeded: true, isSpell: true };
    expect(lowerSaveOffered(base)).toBe(true);
    expect(lowerSaveOffered({ ...base, sees: true })).toBe(true);
    expect(lowerSaveOffered({ ...base, sees: false })).toBe(false);
    expect(lowerSaveOffered({ ...base, succeeded: false })).toBe(false);
    expect(lowerSaveOffered({ ...base, isSpell: false })).toBe(false);
    expect(lowerSaveOffered({ ...base, repeated: true })).toBe(false);
    expect(lowerSaveOffered({ ...base, done: true })).toBe(false);
  });

  it("Uncertain Footing: no Dash while hampered (`noDash` on its effect)", () => {
    expect(CONTENT["uncertain-footing"].noDash).toBe("AnCCtvz0Cgz1YOrj");
    expect(validateEntry(CONTENT["uncertain-footing"], { facts })).toEqual([]);
    expect(validateEntry({ noDash: "short" }).length).toBeGreaterThan(0);
    expect(validateEntry({ noDash: true }).length).toBeGreaterThan(0);
  });

  it("a use takes the Dash action through its item's basic action or what its activity declares, not a choice", () => {
    expect(takesDash("dash", null)).toBe(true);
    expect(takesDash(null, "dash")).toBe(true);
    expect(takesDash(null, ["disengage", "dash"])).toBe(true);
    expect(takesDash("dodge", null)).toBe(false);
    expect(takesDash(null, { choose: ["dash", "disengage"] })).toBe(false);
    expect(takesDash(null, null)).toBe(false);
  });

  it("no comment of the module's table leaves these four for a later lot", async () => {
    const fs = await import("node:fs");
    const lines = fs.readFileSync(new URL("../module/scripts/content/arcana-unleashed.mjs", import.meta.url), "utf8").split(/\r?\n/);
    for ( const name of ["vision-of-elapsing-eons", "power-word-pain", "modify-magic", "uncertain-footing"] ) {
      const at = lines.findIndex(l => l.startsWith(`  "${name}":`));
      let start = at;
      while ( lines[start - 1]?.trim().startsWith("//") ) start--;
      expect(lines.slice(start, at).join(" "), name).not.toMatch(/later lot/);
    }
  });
});

describe("Arcana Unleashed module: reactions and movement (family 4)", () => {
  const ok = entry => expect(validateEntry(entry, { facts })).toEqual([]);

  it("Masterful Shots: seen missing the archer — move away by half the Speed, then a ranged attack against the attacker", () => {
    const [d] = CONTENT["masterful-shots"].triggers;
    expect(d.on).toBe("isMissed");
    expect(d.if).toEqual({ "target.seesSource": true });
    expect(d.do).toEqual([{ type: "use", activity: "mtTbIrpj3QeIsFPL" }, { type: "withdraw", fraction: 0.5 }, { type: "strike", attack: "ranged" }]);
    ok(CONTENT["masterful-shots"]);
  });

  it("Instinctive Charm: a hit from within 30 feet — the attacker's save, a miss if failed, the attack turned onto another creature", () => {
    const entry = CONTENT["instinctive-charm"];
    expect(entry.afterCast).toEqual({ regain: true, school: "enc", slot: true });
    const [d] = entry.triggers;
    expect(d.on).toBe("isHit");
    expect(d.if).toEqual({ "target.within": { distance: 30, units: "ft" }, "target.seesSource": true });
    expect(d.do).toEqual([{ type: "use", activity: "JdC3A5X7ka74d5oH", target: "source" }, { type: "miss", ifSourceFails: true }, { type: "deflect" }]);
    ok(entry);
  });

  it("Moment of Prescience: the second use — an attack that hits the caster misses", () => {
    const entry = CONTENT["moment-of-prescience"];
    expect(entry.rollBonus.reroll).toEqual({ sets: 20 });
    expect(entry.triggers).toEqual([{ on: "isHit", do: [{ type: "use", activity: "HEiET7mobxKzYYfF" }, { type: "miss" }] }]);
    ok(entry);
  });

  it("Spell Subterfuge: Sneaky Casting keeps the caster hidden (`hiddenCasting`)", () => {
    expect(CONTENT["spell-subterfuge"].hiddenCasting).toBe(true);
    ok(CONTENT["spell-subterfuge"]);
    expect(validateEntry({ hiddenCasting: 1 }).length).toBeGreaterThan(0);
  });

  it("validates `withdraw` and `strike`: options, the isMissed moment, a use", () => {
    const use = { type: "use", activity: "mtTbIrpj3QeIsFPL" };
    ok({ triggers: [{ on: "isMissed", do: [use, { type: "withdraw", fraction: 1 }, { type: "strike", attack: "melee" }] }] });
    for ( const bad of [{ type: "withdraw" }, { type: "withdraw", fraction: 0 }, { type: "withdraw", fraction: 1.5 }, { type: "withdraw", fraction: 0.5, extra: 1 },
      { type: "strike" }, { type: "strike", attack: "spell" }] ) {
      expect(validateEntry({ triggers: [{ on: "isMissed", do: [use, bad] }] }).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
    expect(validateEntry({ triggers: [{ on: "isHit", do: [use, { type: "withdraw", fraction: 0.5 }] }] }).length).toBeGreaterThan(0);
    expect(validateEntry({ triggers: [{ on: "isMissed", do: [{ type: "strike", attack: "ranged" }] }] }).length).toBeGreaterThan(0);
  });

  it("validates `miss.ifSourceFails` (a use aimed at the source) and `deflect` (isHit, with a miss)", () => {
    const aimed = { type: "use", activity: "JdC3A5X7ka74d5oH", target: "source" };
    ok({ triggers: [{ on: "isHit", do: [aimed, { type: "miss", ifSourceFails: true }, { type: "deflect" }] }] });
    ok({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "miss" }, { type: "deflect" }] }] });
    const errs = d => validateEntry({ triggers: [d] });
    expect(errs({ on: "isHit", do: [{ type: "use" }, { type: "miss", ifSourceFails: true }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isHit", do: [aimed, { type: "miss", ifSourceFails: "yes" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isHit", do: [aimed, { type: "miss", other: true }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isHit", do: [aimed, { type: "deflect" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isMissed", do: [aimed, { type: "miss" }, { type: "deflect" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isHit", do: [aimed, { type: "miss" }, { type: "deflect", to: "any" }] }).length).toBeGreaterThan(0);
  });

  it("the miss holds without condition, or only on the attacker's failed save", () => {
    expect(missHolds()).toBe(true);
    expect(missHolds({ ifSourceFails: false })).toBe(true);
    expect(missHolds({ ifSourceFails: true, sourceSave: { success: false } })).toBe(true);
    expect(missHolds({ ifSourceFails: true, sourceSave: { success: true } })).toBe(false);
    expect(missHolds({ ifSourceFails: true, sourceSave: null })).toBe(false);
  });

  it("the deflected attack lands on a living creature within range, neither the attacker nor the reactor", () => {
    const candidates = [{ id: "A", gap: 0, alive: true }, { id: "R", gap: 1, alive: true }, { id: "near", gap: 1, alive: true },
      { id: "far", gap: 7, alive: true }, { id: "dead", gap: 1, alive: false }, { id: "edge", gap: 6, alive: true }];
    expect(deflectTargets(candidates, { attacker: "A", reactor: "R", reach: 6 })).toEqual(["near", "edge"]);
    expect(deflectTargets(candidates, { attacker: "A", reactor: "R", reach: 1 })).toEqual(["near"]);
    expect(deflectTargets(candidates, { attacker: "A", reactor: "R", reach: 0 })).toEqual([]);
    expect(deflectTargets([], { attacker: "A", reactor: "R", reach: 6 })).toEqual([]);
  });

  it("the move away is a share of the Speed in whole squares", () => {
    expect(withdrawCells(30, 0.5, 5)).toBe(3);
    expect(withdrawCells(35, 0.5, 5)).toBe(3);
    expect(withdrawCells(30, 1, 5)).toBe(6);
    expect(withdrawCells(0, 0.5, 5)).toBe(0);
    expect(withdrawCells(30, 0.5, 0)).toBe(0);
  });

  it("every client hears the outcome: the attack turned aside, the move away", () => {
    expect(actionSound("deflect", "success")).toBeTruthy();
    expect(actionSound("deflect", "failure")).toBeTruthy();
    expect(actionSound("withdraw", "success")).toBeTruthy();
  });

  it("no comment of the module's table leaves these four for a later lot or the table", async () => {
    const fs = await import("node:fs");
    const lines = fs.readFileSync(new URL("../module/scripts/content/arcana-unleashed.mjs", import.meta.url), "utf8").split(/\r?\n/);
    for ( const name of ["masterful-shots", "instinctive-charm", "moment-of-prescience", "spell-subterfuge"] ) {
      const at = lines.findIndex(l => l.startsWith(`  "${name}":`));
      let start = at;
      while ( lines[start - 1]?.trim().startsWith("//") ) start--;
      expect(lines.slice(start, at).join(" "), name).not.toMatch(/later lot|left to the table/);
    }
  });
});

describe("Arcana Unleashed module: small additions (family 5)", () => {
  const ok = entry => expect(validateEntry(entry, { facts })).toEqual([]);

  it("Necromancy Adept: the slot's level added to the Hit Dice healing (`healBonus`)", () => {
    const [rule] = afterCastRules(CONTENT["necromancy-adept"].afterCast);
    expect(rule.healBonus).toBe("slot");
    expect(healBonusFor(rule, cast("nec", { level: 3 }))).toBe(3);
    expect(healBonusFor(rule, cast("nec", { level: 1 }))).toBe(1);
    // `@scaling` keeps counting the Hit Point Dice: no `scaling: "slot"`.
    expect(scalingFor(rule, cast("nec", { level: 3 }))).toBeUndefined();
    ok(CONTENT["necromancy-adept"]);
  });

  it("validates `healBonus`: \"slot\" only, never with regain", () => {
    const base = { activity: "Jfp93ByzrF0FbARE", school: "nec", slot: true };
    expect(validateAfterCast({ ...base, healBonus: "slot" })).toEqual([]);
    expect(validateAfterCast({ ...base, healBonus: 2 }).length).toBeGreaterThan(0);
    expect(validateAfterCast({ regain: true, healBonus: "slot" }).length).toBeGreaterThan(0);
    expect(healBonusFor({ activity: "Jfp93ByzrF0FbARE" }, cast("nec", { level: 4 }))).toBe(0);
  });

  it("Namer's Needle: on a hit with its attack, the wielder may make it a Critical Hit, paid with Named Target's use", () => {
    const entry = CONTENT["namers-needle"];
    expect(entry.savedEffects).toEqual(["oLg9Mqd8qOPet8yA"]);
    expect(entry.triggers).toEqual([{ on: "preDamageRoll", ask: { uses: "ChyuAZKFIpEACmYs" }, if: { "activity.id": "1dtpibOzLkKSeZjc" },
      do: [{ type: "crit" }] }]);
    ok(entry);
  });

  it("validates `crit`: alone, at preDamageRoll, chosen (`ask`), no option", () => {
    const errs = d => validateEntry({ triggers: [d] }, { facts });
    expect(errs({ on: "preDamageRoll", ask: true, do: [{ type: "crit" }] })).toEqual([]);
    expect(errs({ on: "preDamageRoll", do: [{ type: "crit" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "isHit", ask: true, do: [{ type: "crit" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "preDamageRoll", ask: true, do: [{ type: "crit" }, { type: "damage", formula: "1d6", damageType: "fire" }] }).length).toBeGreaterThan(0);
    expect(errs({ on: "preDamageRoll", ask: true, do: [{ type: "crit", times: 2 }] }).length).toBeGreaterThan(0);
  });

  it("Vestige Companion: Dodge unless commanded, through a Command activity (Bonus Action) the data lacks", () => {
    const entry = CONTENT["vestige-companion"];
    expect(entry.summon).toEqual({ initiative: "after", replaces: true, vanishesAtZero: true, vanishesWithCaster: true,
      commanded: { activity: "dasVestigeComman" } });
    const [fix] = entry.dataFixes;
    expect(fix.path).toBe("system.activities.dasVestigeComman");
    expect(fix.value).toMatchObject({ _id: "dasVestigeComman", type: "utility", activation: { type: "bonus" } });
    expect(validateDataFixes(entry.dataFixes)).toEqual([]);
    ok(entry);
  });

  it("the Command is added to the shipped feature, once", () => {
    const item = { system: { identifier: "vestige-companion", activities: { XJC90pq5QL1ogyZk: { _id: "XJC90pq5QL1ogyZk", type: "summon" } } } };
    const fixes = CONTENT["vestige-companion"].dataFixes;
    expect(dataFixPlan(item, fixes).item).toHaveProperty(["system.activities.dasVestigeComman"]);
    const { data } = withDataFixes(item, fixes);
    expect(Object.keys(data.system.activities)).toEqual(["XJC90pq5QL1ogyZk", "dasVestigeComman"]);
    expect(planIsEmpty(dataFixPlan(data, fixes))).toBe(true);
  });

  it("no comment of the module's table leaves these three for a later lot", async () => {
    const fs = await import("node:fs");
    const lines = fs.readFileSync(new URL("../module/scripts/content/arcana-unleashed.mjs", import.meta.url), "utf8").split(/\r?\n/);
    for ( const name of ["necromancy-adept", "namers-needle", "vestige-companion"] ) {
      const at = lines.findIndex(l => l.startsWith(`  "${name}":`));
      let start = at;
      while ( lines[start - 1]?.trim().startsWith("//") ) start--;
      expect(lines.slice(start, at).join(" "), name).not.toMatch(/later lot/);
    }
  });
});

describe("Arcana Unleashed module: bench campaign C2", () => {
  it("Arcanist's Bestiary: every creature type but Humanoid saves against its Charm Monster with Disadvantage", () => {
    const entry = CONTENT["arcanists-bestiary"];
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(entry.saveDisadvantageFor).toEqual(CREATURE_TYPES.filter(t => t !== "humanoid"));
  });
  it("the rule is read on the spell's copy and on the item that cast it", () => {
    const book = CONTENT["arcanists-bestiary"];
    expect(disadvantagedByType([{}, book], "undead")).toBe(true);
    expect(disadvantagedByType([{}, book], "humanoid")).toBe(false);
    expect(disadvantagedByType([{ saveDisadvantageFor: ["construct"] }, null], "construct")).toBe(true);
    expect(disadvantagedByType([null, undefined], "undead")).toBe(false);
    expect(disadvantagedByType([book], null)).toBe(false);
  });
});

describe("Arcana Unleashed: Prismatic Rune, an enchantment spent by one casting", () => {
  it("the rune declares it, the key is known and only takes true", () => {
    expect(CONTENT["prismatic-rune"].enchantmentSpent).toBe(true);
    expect(validateEntry(CONTENT["prismatic-rune"], "prismatic-rune")).toEqual([]);
    expect(validateEntry({ enchantmentSpent: "yes" }, "x").join(" ")).toContain("enchantmentSpent: true or absent");
  });
});
