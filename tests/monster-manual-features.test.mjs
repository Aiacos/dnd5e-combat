import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { MONSTER_MANUAL_FEATURES } from "../module/scripts/content/monster-manual-features.mjs";

// Monster Manual 2024 module (dnd-monster-manual), second lot: the table as a whole. Every feature sits under an identifier of the
// lot's own, bound to one item of the module; an entry bound away from a shared identifier keeps those of that identifier's keys that are
// its own feature's, and only those.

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
    expect(IDS).toHaveLength(111);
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

  it("a feature bound away from a shared identifier keeps that identifier's keys that are its own", () => {
    const kept = {
      "xmm-darkmantle-darkness-aura": ["darkness-aura", ["magical"]],
      "xmm-poltergeist-telekinetic-thrust": ["telekinetic-thrust", ["magical"]],
      "xmm-treant-animate-trees": ["animate-trees", ["magical"]]
    };
    for ( const [id, [from, keys] ] of Object.entries(kept) ) {
      for ( const key of keys ) expect(CONTENT[id][key], `${id}.${key}`).toEqual(CONTENT[from][key]);
    }
  });

  it("a feature bound away from a homonym drops what its item does not have", () => {
    // Living Shadow is also a Dark Gift, whose table, effect and activity the dragons' trait does not carry; the shared bite's data fix names an
    // activity these four bites do not have, and none of them lowers the Hit Point maximum by that identifier's rule.
    for ( const id of ["xmm-juvenile-shadow-dragon-living-shadow", "xmm-shadow-dragon-living-shadow"] ) expect(Object.keys(CONTENT[id]), id).toEqual(["effectWhile"]);
    for ( const id of ["xmm-phase-spider-bite", "xmm-worg-bite", "xmm-vampire-spawn-bite", "xmm-vampire-bite-bat-or-vampire-form-only"] ) {
      expect(CONTENT[id].dataFixes, id).toBeUndefined();
      expect(CONTENT[id].drain, id).toBeUndefined();
    }
  });
});
