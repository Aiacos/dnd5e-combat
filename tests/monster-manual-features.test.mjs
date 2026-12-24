import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { MONSTER_MANUAL_FEATURES } from "../module/scripts/content/monster-manual-features.mjs";

// Monster Manual 2024 module (dnd-monster-manual), second lot: the table as a whole. Every feature sits under an identifier of the
// lot's own, bound to one item of the module; an entry bound away from a shared identifier keeps that identifier's keys.

const IDS = Object.keys(MONSTER_MANUAL_FEATURES);
const conditions = value => {
  if ( !value || (typeof value !== "object") ) return [];
  if ( Array.isArray(value) ) return value.flatMap(conditions);
  return Object.entries(value).flatMap(([key, inner]) => (["if", "requires", "unaffectedIf", "effectsIf", "detects"].includes(key) && inner && (typeof inner === "object")) ? [inner] : conditions(inner));
};
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(MONSTER_MANUAL_FEATURES).flatMap(e => conditions(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));

describe("Monster Manual, second lot: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    expect(IDS).toHaveLength(114);
    for ( const [id, entry] of Object.entries(MONSTER_MANUAL_FEATURES) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every entry is bound to an item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("xmm-"));
    expect([...new Set(bound.map(([, identifier]) => identifier))].sort()).toEqual([...IDS].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });

  it("an entry that names an identifier of the lot names its own, or another entry of the lot", () => {
    // A mark's name is the lot's own too: declared by one entry, read by that entry or by another.
    const marks = new Set(JSON.stringify(MONSTER_MANUAL_FEATURES).match(/"mark":"xmm-[a-z-]+"/g)?.map(m => m.slice(8, -1)) ?? []);
    for ( const [id, entry] of Object.entries(MONSTER_MANUAL_FEATURES) ) {
      for ( const name of JSON.stringify(entry).match(/xmm-[a-z-]+/g) ?? [] ) expect(IDS.includes(name) || marks.has(name), `${id} names ${name}`).toBe(true);
    }
  });

  it("a feature bound away from a shared identifier keeps that identifier's keys", () => {
    const kept = {
      "xmm-darkmantle-darkness-aura": ["darkness-aura", ["magical"]],
      "xmm-poltergeist-telekinetic-thrust": ["telekinetic-thrust", ["magical"]],
      "xmm-treant-animate-trees": ["animate-trees", ["magical"]],
      "xmm-juvenile-shadow-dragon-living-shadow": ["living-shadow", ["drawsOnEnd", "effectEnds", "gmAlert", "onNatural1"]],
      "xmm-shadow-dragon-living-shadow": ["living-shadow", ["drawsOnEnd", "effectEnds", "gmAlert", "onNatural1"]],
      "xmm-phase-spider-bite": ["bite", ["dataFixes", "drain"]],
      "xmm-worg-bite": ["bite", ["dataFixes", "drain"]],
      "xmm-vampire-spawn-bite": ["bite", ["dataFixes"]],
      "xmm-vampire-bite-bat-or-vampire-form-only": ["bite", ["dataFixes"]]
    };
    for ( const [id, [from, keys] ] of Object.entries(kept) ) {
      for ( const key of keys ) expect(CONTENT[id][key], `${id}.${key}`).toEqual(CONTENT[from][key]);
    }
    // The two vampires' bites heal by their own text: the shared bite's drain is not theirs.
    expect(CONTENT["xmm-vampire-spawn-bite"].drain).toBeUndefined();
    expect(CONTENT["xmm-vampire-bite-bat-or-vampire-form-only"].drain).toBeUndefined();
  });

  it("the data fixes kept from the shared bite are valid and name the value they expect", () => {
    const fixed = IDS.filter(id => CONTENT[id].dataFixes);
    expect(fixed).toHaveLength(4);
    for ( const id of fixed ) {
      expect(validateDataFixes(CONTENT[id].dataFixes), id).toEqual([]);
      for ( const fix of CONTENT[id].dataFixes ) expect("from" in fix, id).toBe(true);
    }
  });
});
