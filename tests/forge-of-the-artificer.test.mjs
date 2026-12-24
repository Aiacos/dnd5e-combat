import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { select, normalize, unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { FORGE_OF_THE_ARTIFICER } from "../module/scripts/content/forge-of-the-artificer.mjs";

// Forge of the Artificer module (dnd-forge-artificer 2.0.0): the declarations of the lot, read with synthetic facts and synthetic
// items in the shape of the module's own (ids and values only). Each condition holds where the item says it does and fails at the opposite.

const IDS = Object.keys(FORGE_OF_THE_ARTIFICER);
const CREATURES = IDS.filter(id => id.startsWith("efa-"));
const conditionsOf = entry => [...(entry.triggers ?? []).map(t => t.if), entry.effectsIf, entry.targets?.requires, entry.targets?.unaffectedIf].filter(Boolean);
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(FORGE_OF_THE_ARTIFICER).flatMap(e => conditionsOf(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));
const declared = (identifier, moment) => (CONTENT[identifier].triggers ?? []).map(d => normalize(d)).filter(d => d.on.includes(moment));
const picks = (identifier, moment, facts) => select(declared(identifier, moment), moment, facts).length;
const within = feet => arg => feet <= arg.distance;
const act = (id, extra) => ({ system: { activities: { [id]: extra } } });

describe("Forge of the Artificer: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    for ( const [id, entry] of Object.entries(FORGE_OF_THE_ARTIFICER) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every creature feature is bound to one item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("efa-"));
    expect(bound.map(([, identifier]) => identifier).sort()).toEqual([...CREATURES].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });

  it("an entry that names itself in a condition, a mark or a rider names its own identifier", () => {
    for ( const [id, entry] of Object.entries(FORGE_OF_THE_ARTIFICER) ) {
      for ( const name of JSON.stringify(entry).match(/efa-[a-z-]+/g) ?? [] ) expect(name, id).toBe(id);
    }
  });
});

describe("Forge of the Artificer: data fixes", () => {
  const fixes = id => CONTENT[id].dataFixes;
  const HIT_DIE = size => ({ type: "hitDice", target: size, value: "1" });
  const USE = { type: "itemUses", value: "1" };

  it("every list is valid", () => {
    for ( const id of IDS ) expect(validateDataFixes(fixes(id) ?? [{ path: "system.x", value: 1 }]), id).toEqual([]);
  });

  it("Aberrant Dragonmark: the reaction die pays the feat's use, the two spell activities pay a Hit Die only", () => {
    const source = { system: { activities: {
      YX4AZokwMKxkmXs6: { consumption: { targets: [] } },
      aK8PGlVRd7LqK0gE: { consumption: { targets: [USE, HIT_DIE("largest")] } },
      sgkP7k9KXARWFCRd: { consumption: { targets: [USE, HIT_DIE("smallest")] } }
    } } };
    const fixed = withDataFixes(source, fixes("aberrant-dragonmark")).data.system.activities;
    expect(fixed.YX4AZokwMKxkmXs6.consumption.targets).toEqual([USE]);
    expect(fixed.aK8PGlVRd7LqK0gE.consumption.targets).toEqual([HIT_DIE("largest")]);
    expect(fixed.sgkP7k9KXARWFCRd.consumption.targets).toEqual([HIT_DIE("smallest")]);
    expect(planIsEmpty(dataFixPlan({ system: { activities: fixed } }, fixes("aberrant-dragonmark")))).toBe(true);
  });

  it("Aberrant Dragonmark: a consumption edited by hand is left as it is", () => {
    const edited = act("YX4AZokwMKxkmXs6", { consumption: { targets: [{ type: "itemUses", value: "2" }] } });
    expect(dataFixPlan(edited, fixes("aberrant-dragonmark")).item?.["system.activities.YX4AZokwMKxkmXs6.consumption.targets"]).toBeUndefined();
  });

  it("Spell-Storing Item: the stored spell's uses follow the Intelligence modifier, two at least; another maximum stays", () => {
    const plan = dataFixPlan(act("366lWSoyJhOQVMR1", { uses: { max: "10" } }), fixes("spell-storing-item"));
    expect(plan.item["system.activities.366lWSoyJhOQVMR1.uses.max"]).toBe("max(2, 2 * @abilities.int.mod)");
    expect(planIsEmpty(dataFixPlan(act("366lWSoyJhOQVMR1", { uses: { max: "6" } }), fixes("spell-storing-item")))).toBe(true);
  });
});

describe("Forge of the Artificer: reactions of the feats and the items", () => {
  it("Greater Mark of Warding: an attack on the bearer, or on a creature it sees within 30 feet", () => {
    const facts = (self, feet, seen) => ({ "target.isSelf": self, "target.nearSelf": within(feet), "self.seesTarget": seen });
    expect(picks("greater-warding", "enemyAttacks", facts(true, 0, true))).toBe(1);
    expect(picks("greater-warding", "enemyAttacks", facts(false, 30, true))).toBe(1);
    expect(picks("greater-warding", "enemyAttacks", facts(false, 35, true))).toBe(0);
    expect(picks("greater-warding", "enemyAttacks", facts(false, 10, false))).toBe(0);
  });

  it("Mark of Sentinel: an adjacent ally the bearer sees, damaged by an attack; never the bearer itself", () => {
    const facts = (attack, feet, self, seen) => ({ "activity.isAttack": attack, "target.nearSelf": within(feet), "target.isSelf": self, "self.seesTarget": seen });
    expect(picks("mark-sentinel", "allyIsDamaged", facts(true, 5, false, true))).toBe(1);
    expect(picks("mark-sentinel", "allyIsDamaged", facts(false, 5, false, true))).toBe(0);
    expect(picks("mark-sentinel", "allyIsDamaged", facts(true, 10, false, true))).toBe(0);
    expect(picks("mark-sentinel", "allyIsDamaged", facts(true, 5, true, true))).toBe(0);
    expect(picks("mark-sentinel", "allyIsDamaged", facts(true, 5, false, false))).toBe(0);
    expect(CONTENT["mark-sentinel"].swapPlaces.activity).toBe(declared("mark-sentinel", "allyIsDamaged")[0].do[0].activity);
  });

  it("Repulsion Shield: a melee hit from an adjacent creature", () => {
    const facts = (melee, feet) => ({ "activity.isMelee": melee, "target.within": within(feet) });
    expect(picks("repulsion-shield", "isHit", facts(true, 5))).toBe(1);
    expect(picks("repulsion-shield", "isHit", facts(false, 5))).toBe(0);
    expect(picks("repulsion-shield", "isHit", facts(true, 10))).toBe(0);
  });
});

describe("Forge of the Artificer: damage added to the Artificer's spells", () => {
  const dealt = types => list => types.some(t => [list].flat().includes(t));

  it("Chemical Mastery: an Artificer spell dealing Acid, Fire or Poison, on its own turn, without an area", () => {
    const facts = (cls, types, turn, shape) => ({ "activity.classSpell": cls, "activity.dealsType": dealt(types), "source.onOwnTurn": turn, "activity.areaShape": shape });
    expect(picks("chemical-mastery", "preDamageRoll", facts("artificer", ["fire"], true, null))).toBe(1);
    expect(picks("chemical-mastery", "preDamageRoll", facts("wizard", ["fire"], true, null))).toBe(0);
    expect(picks("chemical-mastery", "preDamageRoll", facts("artificer", ["cold"], true, null))).toBe(0);
    expect(picks("chemical-mastery", "preDamageRoll", facts("artificer", ["acid"], false, null))).toBe(0);
    expect(picks("chemical-mastery", "preDamageRoll", facts("artificer", ["poison"], true, "sphere"))).toBe(0);
    expect(declared("chemical-mastery", "preDamageRoll")[0].oncePerTurn).toBe(true);
    // The Resistances and the Immunity are the item's own Trait advancement: the entry does not grant them a second time.
    expect(CONTENT["chemical-mastery"].grantsResistances).toBeUndefined();
  });

  it("Alchemical Savant: a spell dealing Acid, Fire or Poison, once per cast, and not its own added part", () => {
    const facts = (spell, types, own) => ({ "activity.isSpell": spell, "activity.dealsType": dealt(types), "activity.enchantedBy": id => own && (id === "alchemical-savant") });
    expect(picks("alchemical-savant", "preDamageRoll", facts(true, ["poison"], false))).toBe(1);
    expect(picks("alchemical-savant", "preDamageRoll", facts(false, ["poison"], false))).toBe(0);
    expect(picks("alchemical-savant", "preDamageRoll", facts(true, ["thunder"], false))).toBe(0);
    expect(picks("alchemical-savant", "preDamageRoll", facts(true, ["fire"], true))).toBe(0);
    expect(declared("alchemical-savant", "preDamageRoll")[0].oncePerCast).toBe(true);
  });

  it("Arcane Firearm: an Artificer spell only, once per cast", () => {
    const facts = (spell, cls) => ({ "activity.isSpell": spell, "activity.classSpell": cls });
    expect(picks("arcane-firearm", "preDamageRoll", facts(true, "artificer"))).toBe(1);
    expect(picks("arcane-firearm", "preDamageRoll", facts(true, "sorcerer"))).toBe(0);
    expect(picks("arcane-firearm", "preDamageRoll", facts(false, "artificer"))).toBe(0);
    expect(declared("arcane-firearm", "preDamageRoll")[0].oncePerCast).toBe(true);
  });
});

describe("Forge of the Artificer: the Steel Defender", () => {
  const facts = (feet, self, seen) => ({ "source.nearSelf": within(feet), "target.isSelf": self, "self.seesSource": seen });

  it("Deflect Attack: a hostile attacker beside the defender, seen, attacking someone else", () => {
    for ( const id of ["efa-steel-defender-deflect-attack", "improved-defender"] ) {
      expect(picks(id, "enemyAttacks", facts(5, false, true)), id).toBe(1);
      expect(picks(id, "enemyAttacks", facts(10, false, true)), id).toBe(0);
      expect(picks(id, "enemyAttacks", facts(5, true, true)), id).toBe(0);
      expect(picks(id, "enemyAttacks", facts(5, false, false)), id).toBe(0);
    }
  });

  it("Improved Defender is the maker's declaration, played by the summoned defender", () => {
    const [d] = declared("improved-defender", "enemyAttacks");
    expect([d.reactor, d.summonedBy]).toEqual(["summon", "steel-defender"]);
    expect(CONTENT["steel-defender"].summon).toEqual({ initiative: "after", replaces: true, vanishesWithCaster: true });
  });
});

describe("Forge of the Artificer: creature features", () => {
  const size = max => ({ "target.sizeAtMost": limit => ["tiny", "sm", "med", "lg", "huge", "grg"].indexOf(max) <= ["tiny", "sm", "med", "lg", "huge", "grg"].indexOf(limit) });
  const holds = (identifier, key, facts) => select([normalize({ on: "x", if: key.split(".").reduce((o, k) => o?.[k], CONTENT[identifier]) })], "x", facts).length === 1;

  it("Battering Mace knocks Prone up to Large, Arcane Whip up to Medium", () => {
    expect(holds("efa-cannith-artificer-battering-mace", "effectsIf", size("lg"))).toBe(true);
    expect(holds("efa-cannith-artificer-battering-mace", "effectsIf", size("huge"))).toBe(false);
    expect(holds("efa-kundarak-warden-arcane-whip", "effectsIf", size("med"))).toBe(true);
    expect(holds("efa-kundarak-warden-arcane-whip", "effectsIf", size("lg"))).toBe(false);
  });

  it("Thunderbolt deafens on a critical hit only", () => {
    expect(holds("efa-lyrandar-scion-thunderbolt", "effectsIf", { "hit.critical": true })).toBe(true);
    expect(holds("efa-lyrandar-scion-thunderbolt", "effectsIf", { "hit.critical": false })).toBe(false);
  });

  it("Crooked Staff: the variant with the extra dice needs a Prone target; the plain attack needs nothing", () => {
    const facts = (variant, prone) => ({ "activity.id": variant ? "s3vzbCzZmeEwxgJE" : "aaaaaaaaaaaaaaaa", "target.hasStatus": s => prone && (s === "prone") });
    expect(holds("efa-medani-inquisitive-crooked-staff", "targets.requires", facts(true, true))).toBe(true);
    expect(holds("efa-medani-inquisitive-crooked-staff", "targets.requires", facts(true, false))).toBe(false);
    expect(holds("efa-medani-inquisitive-crooked-staff", "targets.requires", facts(false, false))).toBe(true);
  });

  it("Intensify Poison leaves out every creature that is not Poisoned", () => {
    const facts = poisoned => ({ "target.hasStatus": s => poisoned && (s === "poisoned") });
    expect(holds("efa-vulkoori-venom-priest-intensify-poison", "targets.unaffectedIf", facts(false))).toBe(true);
    expect(holds("efa-vulkoori-venom-priest-intensify-poison", "targets.unaffectedIf", facts(true))).toBe(false);
  });

  it("Smackback: a weapon strike back at an adjacent attacker, or the feature's own activity", () => {
    expect(picks("efa-daask-bruiser-smackback", "isDamaged", { "target.within": within(5) })).toBe(2);
    expect(picks("efa-daask-bruiser-smackback", "isDamaged", { "target.within": within(15) })).toBe(1);
  });

  it("Spontaneous Barrier: the creature itself when hit, or an ally it sees", () => {
    expect(picks("efa-medani-inquisitive-spontaneous-barrier", "isHit", {})).toBe(1);
    expect(picks("efa-medani-inquisitive-spontaneous-barrier", "allyIsHit", { "target.isSelf": false, "self.seesTarget": true })).toBe(1);
    expect(picks("efa-medani-inquisitive-spontaneous-barrier", "allyIsHit", { "target.isSelf": false, "self.seesTarget": false })).toBe(0);
  });

  it("the two hunting marks give Advantage against the marked creature only, and one mark at a time", () => {
    for ( const id of ["efa-medani-inquisitive-inquisitive-eye", "efa-tharashk-hunter-mark-of-tharashk"] ) {
      expect(picks(id, "preAttackRoll", { "target.hasEffectFrom": name => name === id }), id).toBe(1);
      expect(picks(id, "preAttackRoll", { "target.hasEffectFrom": () => false }), id).toBe(0);
      expect([CONTENT[id].endsWhen, CONTENT[id].knownToOrigin], id).toEqual([{ reused: true }, true]);
    }
  });

  it("Mind Curse and the Marshal's Longsword weigh on the attacks of the creature that carries the effect", () => {
    expect(picks("efa-dreaming-dark-infiltrator-mind-curse", "preAttackRoll", { "source.hasEffectFromTarget": n => n === "efa-dreaming-dark-infiltrator-mind-curse" })).toBe(1);
    expect(picks("efa-dreaming-dark-infiltrator-mind-curse", "preAttackRoll", { "source.hasEffectFromTarget": () => false })).toBe(0);
    const [sword] = declared("efa-sentinel-marshal-longsword", "preAttackRoll");
    expect(sword.do.map(s => s.type)).toEqual(["disadvantage", "consume"]);
    expect(CONTENT["efa-sentinel-marshal-longsword"].effectEnds[sword.fromEffect]).toBe("casterTurnStart");
  });

  it("Lightning Cage and Lunar Wisp place a mark that ends with the creature's next turn", () => {
    for ( const [id, moment] of [["efa-orien-enforcer-lightning-cage", "failedSave"], ["efa-vadalis-heir-lunar-wisp", "hit"]] ) {
      const [step] = declared(id, moment)[0].do;
      expect([step.type, step.mark], id).toEqual(["mark", id]);
      expect(CONTENT[id].effectEnds[`mark:${id}`], id).toBe("casterTurnEnd");
    }
    expect(CONTENT["efa-vadalis-heir-lunar-wisp"].revealsInvisible).toBe(true);
  });
});
