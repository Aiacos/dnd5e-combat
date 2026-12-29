import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { afterCastAction } from "../module/scripts/core/spells/after-cast.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { PLAYERS_HANDBOOK_SECOND_LOT } from "../module/scripts/content/players-handbook-second-lot.mjs";

// Player's Handbook 2024 (dnd-players-handbook), second lot: the table as a whole and its data fixes, read with synthetic items in the shape of the module's own (ids and
// values only).

const IDS = Object.keys(PLAYERS_HANDBOOK_SECOND_LOT);
const BOUND = IDS.filter(id => id.startsWith("xphb-"));
const conditions = value => {
  if ( !value || (typeof value !== "object") ) return [];
  if ( Array.isArray(value) ) return value.flatMap(conditions);
  return Object.entries(value).flatMap(([key, inner]) => (["if", "requires", "unaffectedIf", "effectsIf", "detects"].includes(key) && inner && (typeof inner === "object")) ? [inner] : conditions(inner));
};
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(PLAYERS_HANDBOOK_SECOND_LOT).flatMap(e => conditions(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));

describe("Player's Handbook 2024 (dnd-players-handbook), second lot: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    expect(IDS).toHaveLength(24);
    for ( const [id, entry] of Object.entries(PLAYERS_HANDBOOK_SECOND_LOT) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every feature under an identifier of the lot's own is bound to an item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("xphb-"));
    expect([...new Set(bound.map(([, identifier]) => identifier))].sort()).toEqual([...BOUND].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });
});

describe("Player's Handbook 2024 (dnd-players-handbook), second lot: data fixes", () => {
  const FIXED = IDS.filter(id => CONTENT[id].dataFixes);
  /** A synthetic item carrying `value` at the path a fix names (on the item, or on one of its effects). */
  const itemWith = (fix, value) => {
    const leaf = fix.path.split(".").reduceRight((inner, key) => ({ [key]: inner }), value);
    return fix.effect ? { effects: [{ _id: fix.effect, ...leaf }] } : leaf;
  };

  it("each fix is valid and names the value it expects", () => {
    expect(FIXED).toHaveLength(2);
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

describe("Player's Handbook 2024 (dnd-players-handbook), second lot: three corrections after play", () => {
  it("Tiny Hut: the entry written under the SRD's identifier serves the module's one, its end when the caster leaves included", () => {
    expect(CONTENT["leomunds-tiny-hut"]).toBe(CONTENT["tiny-hut"]);
    expect(CONTENT["leomunds-tiny-hut"].endsWhen).toEqual({ leavesArea: true, reused: true });
  });

  it("Expert Divination: a slot really spent, of level 2 or higher, and nothing else, gives one back", () => {
    const rule = CONTENT["expert-divination"].afterCast;
    const cast = { isSpell: true, school: "div", level: 2, slot: true, slotSpent: true, castTime: "action", does: [], ownTurn: true };
    expect(afterCastAction(rule, cast)).toBe("offer");
    expect(afterCastAction(rule, { ...cast, slotSpent: false })).toBe(null);
    expect(afterCastAction(rule, { ...cast, level: 1 })).toBe(null);
    expect(afterCastAction(rule, { ...cast, school: "evo" })).toBe(null);
  });

  it("Undying Sentinel: the 1 Hit Point the paladin drops to is part of the healing", () => {
    expect(CONTENT["undying-sentinel"].dataFixes[0].value).toBe("1 + 3 * @classes.paladin.levels");
  });
});
