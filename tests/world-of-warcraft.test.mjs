import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { select, normalize, unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { WORLD_OF_WARCRAFT } from "../module/scripts/content/world-of-warcraft.mjs";

// World of Warcraft module (dnd-world-warcraft): the declarations of the lot, read with synthetic facts and synthetic items in
// the shape of the module's own (ids and values only). Each condition holds where the item says it does and fails at the opposite.

const IDS = Object.keys(WORLD_OF_WARCRAFT);
const BOUND = IDS.filter(id => id.startsWith("wow-"));
const conditionsOf = entry => [...(entry.triggers ?? []).map(t => t.if), entry.effectsIf, entry.targets?.requires, entry.targets?.unaffectedIf,
  entry.ignoresResistance?.if, ...Object.values(entry.spellTargets ?? {}).flatMap(t => [t.requires, t.unaffectedIf]), entry.sense?.detects].filter(Boolean);
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(WORLD_OF_WARCRAFT).flatMap(e => conditionsOf(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));
const declared = (identifier, moment) => (CONTENT[identifier].triggers ?? []).map(d => normalize(d)).filter(d => d.on.includes(moment));
const picks = (identifier, moment, facts) => select(declared(identifier, moment), moment, facts).length;
const holds = (condition, facts) => select([normalize({ on: "x", if: condition })], "x", facts).length === 1;

describe("World of Warcraft: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    expect(IDS).toHaveLength(101);
    for ( const [id, entry] of Object.entries(WORLD_OF_WARCRAFT) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every feature under an identifier of the lot's own is bound to an item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("wow-"));
    expect([...new Set(bound.map(([, identifier]) => identifier))].sort()).toEqual([...BOUND].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });

  it("an entry that names an identifier of the lot names its own, or another entry of the lot", () => {
    for ( const [id, entry] of Object.entries(WORLD_OF_WARCRAFT) ) {
      for ( const name of JSON.stringify(entry).match(/wow-[a-z-]+/g) ?? [] ) expect(IDS.includes(name), `${id} names ${name}`).toBe(true);
    }
    // Master of Flames names Magma Blast under the identifier this lot binds it to, the other four under the module's own.
    expect(CONTENT["wow-ragnaros-master-of-flames"].ignoresResistance.if["activity.identifier"]).toContain("wow-ragnaros-magma-blast");
  });

  it("every Multiattack plan names what it counts", () => {
    const plans = IDS.filter(id => CONTENT[id].multiattackPlan);
    expect(plans).toHaveLength(6);
    for ( const id of plans ) {
      const { options, replace = [] } = CONTENT[id].multiattackPlan;
      for ( const part of [...options.flat(), ...replace] ) {
        expect(Number.isInteger(part.n) && (part.n > 0), id).toBe(true);
        expect(part.refs.length > 0 && part.refs.every(r => /^(identifier|name|id):.+/.test(r)), id).toBe(true);
      }
    }
  });
});

describe("World of Warcraft: data fixes", () => {
  const FIXED = IDS.filter(id => CONTENT[id].dataFixes);
  /** A synthetic item carrying `value` at the path a fix names (on the item, or on one of its effects). */
  const itemWith = (fix, value) => {
    const leaf = fix.path.split(".").reduceRight((inner, key) => ({ [key]: inner }), value);
    return fix.effect ? { effects: [{ _id: fix.effect, ...leaf }] } : leaf;
  };

  it("five items are corrected, each fix valid and naming the value it expects", () => {
    expect(FIXED.sort()).toEqual(["bloodied-frenzy", "highmountain-tauren-lineage", "remorseless-winter", "soul-fragments", "starfall"]);
    for ( const id of FIXED ) {
      expect(validateDataFixes(CONTENT[id].dataFixes), id).toEqual([]);
      for ( const fix of CONTENT[id].dataFixes ) expect("from" in fix, id).toBe(true);
    }
  });

  it("a fix applies to the module's value and leaves any other value alone", () => {
    for ( const id of FIXED ) {
      for ( const fix of CONTENT[id].dataFixes ) {
        expect(planIsEmpty(dataFixPlan(itemWith(fix, fix.from), [fix])), id).toBe(false);
        expect(planIsEmpty(dataFixPlan(itemWith(fix, fix.value), [fix])), id).toBe(true);
        expect(planIsEmpty(dataFixPlan(itemWith(fix, "edited by hand"), [fix])), id).toBe(true);
      }
    }
  });
});

describe("World of Warcraft: conditions, at their case and at the opposite", () => {
  it("Fingers of Frost and Hot Streak set a resistance aside for the bearer's spells only", () => {
    for ( const [id, type] of [["fingers-of-frost", "cold"], ["hot-streak", "fire"]] ) {
      expect(CONTENT[id].ignoresResistance.types, id).toEqual([type]);
      expect(holds(CONTENT[id].ignoresResistance.if, { "activity.isSpell": true }), id).toBe(true);
      expect(holds(CONTENT[id].ignoresResistance.if, { "activity.isSpell": false }), id).toBe(false);
    }
  });

  it("Bloodied Frenzy: Advantage only while Bloodied, the item's always-on effect switched off", () => {
    expect(picks("bloodied-frenzy", "preAttackRoll", { "source.hasStatus": s => s === "bloodied" })).toBe(1);
    expect(picks("bloodied-frenzy", "preAttackRoll", { "source.hasStatus": () => false })).toBe(0);
    expect(CONTENT["bloodied-frenzy"].dataFixes).toEqual([{ effect: "QtlWSr21GxUoat4k", path: "disabled", from: false, value: true }]);
  });

  it("Tree of Life: Advantage for Druid spells while the caster carries the spell's effect", () => {
    const facts = (carried, cls) => ({ "source.hasEffect": n => carried && (n === "tree-of-life"), "activity.classSpell": c => c === cls });
    expect(picks("tree-of-life", "preAttackRoll", facts(true, "druid"))).toBe(1);
    expect(picks("tree-of-life", "preAttackRoll", facts(false, "druid"))).toBe(0);
    expect(picks("tree-of-life", "preAttackRoll", facts(true, "wizard"))).toBe(0);
  });

  it("Spirit Wolf Strike marks on a failed save, gives Advantage against the marked creature, and the mark ends with Thrall's next turn", () => {
    const id = "wow-thrall-spirit-wolf-strike";
    expect(declared(id, "failedSave")[0].do[0]).toMatchObject({ type: "mark", mark: id, seconds: 12 });
    expect(picks(id, "preAttackRoll", { "target.hasMark": m => m === id })).toBe(1);
    expect(picks(id, "preAttackRoll", { "target.hasMark": () => false })).toBe(0);
    expect(CONTENT[id].effectEnds[`mark:${id}`]).toBe("casterTurnEnd");
  });

  it("Drink Magic marks on a failed save until the felhound's next turn; Caustic Bile's mark deals its damage once and goes", () => {
    expect(declared("wow-felhound-drink-magic", "failedSave")[0].do[0]).toMatchObject({ type: "mark", mark: "wow-felhound-drink-magic", seconds: 6 });
    expect(CONTENT["wow-felhound-drink-magic"].effectEnds["mark:wow-felhound-drink-magic"]).toBe("casterTurnStart");
    const [bile] = declared("wow-akumai-caustic-bile", "endOfTurn");
    expect(bile.fromMark).toBe("wow-akumai-caustic-bile");
    expect(bile.do.map(s => s.type)).toEqual(["damage", "remove"]);
  });

  it("the Scimitar's rider is asked only of a creature not already carrying it", () => {
    const id = "wow-edwin-vancleef-scimitar";
    expect(holds(CONTENT[id].effectsIf, { "target.hasEffect": () => false })).toBe(true);
    expect(holds(CONTENT[id].effectsIf, { "target.hasEffect": n => n === id })).toBe(false);
  });
});
