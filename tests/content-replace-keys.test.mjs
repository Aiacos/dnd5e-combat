import { describe, it, expect } from "vitest";
import { ENTRY_TABLES, BRICKS } from "../module/scripts/content/index.mjs";

/**
 * Keys merged by "replace" (core/content/merge.mjs): when two content tables declare one of them for the same identifier, the later table
 * silently replaces the earlier one (a data fix or an offer vanishes without a sound). Each of these keys has one table per identifier.
 */
const REPLACED_KEYS = ["dataFixes", "afterItem", "atInitiative", "helpReach", "helpSwap", "pickTargets"];

describe("content tables: a replaced key is declared once per identifier", () => {
  for ( const key of REPLACED_KEYS ) {
    it(`${key}: no identifier in two tables`, () => {
      const declared = new Map();
      ENTRY_TABLES.forEach((table, index) => {
        for ( const [id, entry] of Object.entries(table) ) if ( entry && (key in entry) ) declared.set(id, [...(declared.get(id) ?? []), `entry table #${index}`]);
      });
      for ( const [source, brickKey] of BRICKS ) {
        if ( (brickKey !== key) || Array.isArray(source) ) continue;
        for ( const id of Object.keys(source) ) declared.set(id, [...(declared.get(id) ?? []), "brick table"]);
      }
      expect(declared.size, "the key is read from the tables").toBeGreaterThan(0);
      const twice = [...declared].filter(([, where]) => where.length > 1).map(([id, where]) => `${id} (${where.join(" + ")})`);
      expect(twice).toEqual([]);
    });
  }
});
