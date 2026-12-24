import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { unknownFacts } from "../module/scripts/core/engine/triggers.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { ADVENTURES_IN_FAERUN_SECOND_LOT } from "../module/scripts/content/adventures-in-faerun-second-lot.mjs";

// Adventures in Faerûn (dnd-adventures-faerun), second lot: the table as a whole.

const IDS = Object.keys(ADVENTURES_IN_FAERUN_SECOND_LOT);
const BOUND = IDS.filter(id => id.startsWith("fraif-"));
const conditions = value => {
  if ( !value || (typeof value !== "object") ) return [];
  if ( Array.isArray(value) ) return value.flatMap(conditions);
  return Object.entries(value).flatMap(([key, inner]) => (["if", "requires", "unaffectedIf", "effectsIf", "detects"].includes(key) && inner && (typeof inner === "object")) ? [inner] : conditions(inner));
};
/** Every fact the lot's conditions name, given as known: the validator then judges the shape of the entries alone. */
const FACTS = Object.fromEntries(Object.values(ADVENTURES_IN_FAERUN_SECOND_LOT).flatMap(e => conditions(e).flatMap(c => unknownFacts(c, {}))).map(k => [k, true]));

describe("Adventures in Faerûn (dnd-adventures-faerun), second lot: the table as a whole", () => {
  it("every entry is valid and reaches the shipped content unchanged", () => {
    expect(IDS).toHaveLength(14);
    for ( const [id, entry] of Object.entries(ADVENTURES_IN_FAERUN_SECOND_LOT) ) {
      expect(validateEntry(entry, { facts: FACTS }), id).toEqual([]);
      expect(CONTENT[id], id).toEqual(entry);
    }
  });

  it("every feature under an identifier of the lot's own is bound to an item of the module, and every binding has its entry", () => {
    const bound = Object.entries(SOURCE_IDENTIFIERS).filter(([, identifier]) => identifier.startsWith("fraif-"));
    expect([...new Set(bound.map(([, identifier]) => identifier))].sort()).toEqual([...BOUND].sort());
    for ( const [key] of bound ) expect(key, key).toMatch(/^[A-Za-z0-9]{16}(\.[A-Za-z0-9]{16})?$/);
  });
});
