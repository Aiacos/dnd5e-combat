import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { select, normalize, unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { RAVENLOFT_FEATURES } from "../module/scripts/content/ravenloft-features.mjs";

// Ravenloft: The Horrors Within module (dnd-ravenloft-horrors-within 2.0.0), second lot: the declarations read with synthetic
// facts and synthetic items in the shape of the module's own (ids and values only). Each condition holds where the item says it
// does and fails at the opposite.

const IDS = Object.keys(RAVENLOFT_FEATURES);
const CREATURES = IDS.filter(id => id.startsWith("rhw-"));
const conditionsOf = entry => [...(entry.triggers ?? []).map(t => t.if), entry.effectsIf, entry.targets?.requires, entry.targets?.unaffectedIf].filter(Boolean);
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(RAVENLOFT_FEATURES).flatMap(e => conditionsOf(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));
const declared = (identifier, moment) => (CONTENT[identifier].triggers ?? []).map(d => normalize(d)).filter(d => d.on.includes(moment));
const picks = (identifier, moment, facts) => select(declared(identifier, moment), moment, facts).length;
const holds = (identifier, key, facts) => select([normalize({ on: "x", if: key.split(".").reduce((o, k) => o?.[k], CONTENT[identifier]) })], "x", facts).length === 1;
const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];
const size = actual => limit => SIZES.indexOf(actual) <= SIZES.indexOf(limit);
const within = feet => arg => feet <= arg.distance;

describe("Ravenloft, second lot: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    for ( const [id, entry] of Object.entries(RAVENLOFT_FEATURES) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every creature feature is bound to one item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("rhw-"));
    expect([...new Set(bound.map(([, identifier]) => identifier))].sort()).toEqual([...CREATURES].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });

  it("the features without an identifier of their own are bound too", () => {
    const bound = new Set(Object.values(SOURCE_IDENTIFIERS));
    for ( const id of ["divine-reaper", "beasts-of-ill-omen", "wayfarer-spirit"] ) expect(bound.has(id), id).toBe(true);
  });

  it("every Multiattack plan names what it counts", () => {
    const plans = CREATURES.filter(id => CONTENT[id].multiattackPlan);
    expect(plans).toHaveLength(9);
    for ( const id of plans ) {
      const { options, replace = [] } = CONTENT[id].multiattackPlan;
      for ( const part of [...options.flat(), ...replace] ) {
        expect(Number.isInteger(part.n) && (part.n > 0), id).toBe(true);
        expect(part.refs.length > 0 && part.refs.every(r => /^(identifier|name|id):.+/.test(r)), id).toBe(true);
      }
    }
  });
});

describe("Ravenloft, second lot: options", () => {
  it("Divine Reaper: a hostile creature dropping within 60 feet, free; its use is paid by a data fix that leaves a hand-made cost alone", () => {
    const facts = (allied, feet) => ({ "target.allied": allied, "source.nearSelf": within(feet) });
    expect(picks("divine-reaper", "seesDrop", facts(false, 60))).toBe(1);
    expect(picks("divine-reaper", "seesDrop", facts(true, 30))).toBe(0);
    expect(picks("divine-reaper", "seesDrop", facts(false, 65))).toBe(0);
    const fixes = CONTENT["divine-reaper"].dataFixes;
    expect(validateDataFixes(fixes)).toEqual([]);
    const item = targets => ({ system: { activities: { pUr8uamxX6DHwfFE: { consumption: { targets } } } } });
    expect(dataFixPlan(item([]), fixes).item["system.activities.pUr8uamxX6DHwfFE.consumption.targets"]).toEqual([{ type: "itemUses", value: "1" }]);
    expect(planIsEmpty(dataFixPlan(item([{ type: "itemUses", value: "2" }]), fixes))).toBe(true);
  });

  it("the two summons and the two Dark Gifts carry their one declaration", () => {
    expect(CONTENT["beasts-of-ill-omen"].summon).toEqual({ initiative: "after", replaces: true });
    expect(CONTENT["soul-trinkets"].afterSneak).toEqual({ activity: "mikmeE5kQxnQ9IcN", radius: 30, units: "ft" });
    expect(CONTENT["wayfarer-spirit"].endsWhen).toEqual({ tempHpGone: true });
  });
});

describe("Ravenloft, second lot: who a creature feature reaches", () => {
  it("size limits: Hand of Fate and Warp up to Large", () => {
    expect(holds("rhw-ankhtepot-hand-of-fate", "targets.unaffectedIf", { "target.sizeAtMost": size("huge") })).toBe(true);
    expect(holds("rhw-ankhtepot-hand-of-fate", "targets.unaffectedIf", { "target.sizeAtMost": size("lg") })).toBe(false);
    expect(holds("rhw-cthulhu-warp", "effectsIf", { "target.sizeAtMost": size("lg") })).toBe(true);
    expect(holds("rhw-cthulhu-warp", "effectsIf", { "target.sizeAtMost": size("grg") })).toBe(false);
  });

  it("Entrapping Pod: only a creature the plant grapples, Large or smaller", () => {
    const facts = (grappled, actual) => ({ "target.grappledBySource": grappled, "target.sizeAtMost": size(actual) });
    expect(holds("rhw-bodytaker-plant-entrapping-pod", "targets.unaffectedIf", facts(true, "med"))).toBe(false);
    expect(holds("rhw-bodytaker-plant-entrapping-pod", "targets.unaffectedIf", facts(false, "med"))).toBe(true);
    expect(holds("rhw-bodytaker-plant-entrapping-pod", "targets.unaffectedIf", facts(true, "huge"))).toBe(true);
  });

  it("Headless Wail spares Constructs and Undead", () => {
    const facts = type => ({ "target.creatureType": type });
    expect(holds("rhw-dullahan-headless-wail", "targets.unaffectedIf", facts("undead"))).toBe(true);
    expect(holds("rhw-dullahan-headless-wail", "targets.unaffectedIf", facts("construct"))).toBe(true);
    expect(holds("rhw-dullahan-headless-wail", "targets.unaffectedIf", facts("humanoid"))).toBe(false);
  });

  it("Bolster Inventions: allied Constructs, and nothing while its maker cannot act", () => {
    const facts = (allied, status) => ({ "target.allied": allied, "source.hasStatus": list => list.includes(status) });
    expect(CONTENT["rhw-viktra-mordenheim-bolster-inventions"].targets.types).toEqual(["construct"]);
    expect(holds("rhw-viktra-mordenheim-bolster-inventions", "targets.unaffectedIf", facts(true, null))).toBe(false);
    expect(holds("rhw-viktra-mordenheim-bolster-inventions", "targets.unaffectedIf", facts(false, null))).toBe(true);
    expect(holds("rhw-viktra-mordenheim-bolster-inventions", "targets.unaffectedIf", facts(true, "stunned"))).toBe(true);
  });

  it("the three lycanthrope curses: a Humanoid only, immune for a day after a successful save", () => {
    for ( const [id, kind] of [["rhw-harkon-lukas-bite-dire-wolf-or-hybrid-form-only", "harkon-lukas"], ["rhw-loup-garou-bite-dire-wolf-or-hybrid-form-only", "loup-garou"],
      ["rhw-wereraven-beak-raven-or-hybrid-form-only", "wereraven"]] ) {
      const facts = (type, marked) => ({ "target.creatureType": type, "target.hasMark": m => marked && (m === `immune:${kind}-curse`) });
      expect(holds(id, "effectsIf", facts("humanoid", false)), id).toBe(true);
      expect(holds(id, "effectsIf", facts("beast", false)), id).toBe(false);
      expect(holds(id, "effectsIf", facts("humanoid", true)), id).toBe(false);
      expect(picks(id, "savedSave", facts("humanoid", false)), id).toBe(1);
      expect(picks(id, "savedSave", facts("beast", false)), id).toBe(0);
      expect(declared(id, "savedSave")[0].do[0]).toMatchObject({ type: "mark", mark: `immune:${kind}-curse`, seconds: 86400 });
    }
  });

  it("conditions on the state of the target: Bloodied, a critical hit, not already carrying the effect, a Humanoid", () => {
    expect(holds("rhw-necrichor-blood-puppeteering", "effectsIf", { "target.bloodied": true })).toBe(true);
    expect(holds("rhw-necrichor-blood-puppeteering", "effectsIf", { "target.bloodied": false })).toBe(false);
    expect(holds("rhw-rudolph-van-richten-silver-sword-cane", "effectsIf", { "hit.critical": true })).toBe(true);
    expect(holds("rhw-rudolph-van-richten-silver-sword-cane", "effectsIf", { "hit.critical": false })).toBe(false);
    expect(holds("rhw-chakuna-barbed-spear", "effectsIf", { "target.hasEffect": () => false })).toBe(true);
    expect(holds("rhw-chakuna-barbed-spear", "effectsIf", { "target.hasEffect": n => n === "rhw-chakuna-barbed-spear" })).toBe(false);
    expect(holds("rhw-yithian-mind-swap", "effectsIf", { "target.creatureType": "humanoid" })).toBe(true);
    expect(holds("rhw-yithian-mind-swap", "effectsIf", { "target.creatureType": "aberration" })).toBe(false);
  });
});

describe("Ravenloft, second lot: reactions, marks and sunlight", () => {
  it("Carrion Stalker: the Tentacle marks its hold, the Stinger's one activity has Advantage against the held creature", () => {
    const [step] = declared("rhw-carrion-stalker-tentacle", "hit")[0].do;
    expect(step).toMatchObject({ type: "mark", mark: "rhw-carrion-stalker-attached" });
    expect(CONTENT["rhw-carrion-stalker-tentacle"].endsWhen.apart).toEqual({ distance: 5, units: "ft", at: "move" });
    const facts = (marked, activity) => ({ "target.hasMark": m => marked && (m === step.mark), "activity.id": activity });
    expect(picks("rhw-carrion-stalker-stinger", "preAttackRoll", facts(true, "eqlTEhsT2bqaze89"))).toBe(1);
    expect(picks("rhw-carrion-stalker-stinger", "preAttackRoll", facts(false, "eqlTEhsT2bqaze89"))).toBe(0);
    expect(picks("rhw-carrion-stalker-stinger", "preAttackRoll", facts(true, "aaaaaaaaaaaaaaaa"))).toBe(0);
  });

  it("Sunlight Hypersensitivity: Disadvantage on its attacks and damage at the start of its turn, in sunlight only", () => {
    for ( const id of ["rhw-vampire-mind-flayer-sunlight-hypersensitivity", "rhw-vampire-nosferatu-sunlight-hypersensitivity"] ) {
      expect(picks(id, "preAttackRoll", { "source.inSunlight": true }), id).toBe(1);
      expect(picks(id, "preAttackRoll", { "source.inSunlight": false }), id).toBe(0);
      expect(picks(id, "startOfTurn", { "self.inSunlight": true }), id).toBe(1);
      expect(picks(id, "startOfTurn", { "self.inSunlight": false }), id).toBe(0);
    }
  });

  it("Transfer Harm halves the hit through the feature's own activity; Bolster Allies is spent by the attack it helps", () => {
    expect(declared("rhw-bodytaker-plant-transfer-harm", "isHit")[0].do.map(s => s.type)).toEqual(["use", "halve"]);
    const [bolster] = declared("rhw-ez-davenir-bolster-allies", "preAttackRoll");
    expect(bolster.do.map(s => s.type)).toEqual(["advantage", "consume"]);
    expect(CONTENT["rhw-ez-davenir-bolster-allies"].effectEnds[bolster.fromEffect]).toBe("bearerTurnEnd");
    expect(picks("rhw-ez-davenir-bolster-allies", "preAttackRoll", { "source.hasEffect": n => n === "rhw-ez-davenir-bolster-allies" })).toBe(1);
    expect(picks("rhw-ez-davenir-bolster-allies", "preAttackRoll", { "source.hasEffect": () => false })).toBe(0);
  });

  it("the save penalties of Illusory Disguise and Meltable are Disadvantage on the six saves", () => {
    for ( const [id, effect] of [["rhw-ramya-vasavadan-illusory-disguise", "q7Dlvc0CvkhxS34Z"], ["rhw-waxwork-meltable", "3R2OJyxpf7nK3yfG"]] ) {
      const changes = CONTENT[id].effectChanges[effect];
      const saves = changes.filter(c => /^system\.abilities\.(str|dex|con|int|wis|cha)\.save\.roll\.mode$/.test(c.key));
      expect(saves, id).toHaveLength(6);
      expect(saves.every(c => (c.type === "add") && (c.value === "-1")), id).toBe(true);
    }
  });
});
