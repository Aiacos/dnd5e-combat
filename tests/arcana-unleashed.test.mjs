import { describe, it, expect } from "vitest";
import { validateSources, validateTable, validateEntry } from "../module/scripts/core/content.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/data-fixes.mjs";
import { ARCANA_UNLEASHED } from "../module/scripts/content/arcana-unleashed.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { CONTENT, ENTRY_TABLES } from "../module/scripts/content/index.mjs";

/** The Arcana Unleashed entries of the shipped sources: every document id of the module starts with "aun". */
const ARCANA_SOURCES = Object.fromEntries(Object.entries(SOURCE_IDENTIFIERS).filter(([key]) => key.startsWith("aun")));

describe("Arcana Unleashed module: groundwork (lot 0)", () => {
  it("its table is one of the shipped entry tables", () => {
    expect(ENTRY_TABLES).toContain(ARCANA_UNLEASHED);
  });

  it("pins 14 spells, 9 origin feats, 32 magic items and 12 creature abilities to a valid identifier", () => {
    expect(validateSources(ARCANA_SOURCES)).toEqual([]);
    const keys = Object.keys(ARCANA_SOURCES);
    expect(keys.filter(k => k.includes(".")).length).toBe(12);
    expect(keys.filter(k => !k.includes(".")).length).toBe(14 + 9 + 32);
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
    expect(validateTable(ARCANA_UNLEASHED)).toEqual([]);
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
    const fixes = CONTENT["martialists-quarterstaff"].dataFixes;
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
