import { describe, it, expect } from "vitest";
import { validateSources } from "../module/scripts/core/content.mjs";
import { ARCANA_UNLEASHED } from "../module/scripts/content/arcana-unleashed.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { CONTENT, ENTRY_TABLES } from "../module/scripts/content/index.mjs";

/** The Arcana Unleashed entries of the shipped sources: every document id of the module starts with "aun". */
const ARCANA_SOURCES = Object.fromEntries(Object.entries(SOURCE_IDENTIFIERS).filter(([key]) => key.startsWith("aun")));

describe("Arcana Unleashed module: groundwork (lot 0)", () => {
  it("its table is one of the shipped entry tables", () => {
    expect(ENTRY_TABLES).toContain(ARCANA_UNLEASHED);
  });

  it("pins 14 spells, 9 origin feats, 32 magic items and 11 creature abilities to a valid identifier", () => {
    expect(validateSources(ARCANA_SOURCES)).toEqual([]);
    const keys = Object.keys(ARCANA_SOURCES);
    expect(keys.filter(k => k.includes(".")).length).toBe(11);
    expect(keys.filter(k => !k.includes(".")).length).toBe(14 + 9 + 32);
  });

  it("the Darkenbeast's Shadow Stalker no longer borrows the shipped Hide-only `shadow-stealth`", () => {
    expect(ARCANA_SOURCES["aunDarkenbeast00.DcD9P8cmiN1nYq23"]).toBe("shadow-stalker");
    expect(CONTENT["shadow-stalker"]).toBeUndefined();
  });

  it("no pinned identifier falls on a rule written for something else", () => {
    // Lot 0 writes no rule: an identifier that already has an entry would be a collision with another book's item.
    const own = new Set(Object.keys(ARCANA_UNLEASHED));
    const taken = Object.values(ARCANA_SOURCES).filter(id => (id in CONTENT) && !own.has(id));
    expect(taken).toEqual([]);
  });
});
