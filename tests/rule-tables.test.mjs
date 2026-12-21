// §207 / Core#26: the house-rule tables of an attack — critical hit table and critical failure (fumble) table share one rule:
// which mode applies to an attacker, how the table reference reads, when a natural 1 draws.
import { describe, it, expect } from "vitest";
import { RULE_TABLES, CRITICAL_MODES, FUMBLE_MODES, tableModeFor, parseTableRef, fumbleDraws } from "../module/scripts/core/attack/rule-tables.mjs";

describe("RULE_TABLES: both tables have the same three settings", () => {
  it("critical hit: criticalMode / criticalTable / criticalNpc, off = standard", () => {
    expect(RULE_TABLES.hit).toMatchObject({ mode: "criticalMode", table: "criticalTable", npc: "criticalNpc", off: "standard" });
    expect(CRITICAL_MODES).toEqual(["standard", "choice", "table", "maxDice"]);
  });
  it("critical failure: fumbleMode / fumbleTable / fumbleNpc, off = off", () => {
    expect(RULE_TABLES.miss).toMatchObject({ mode: "fumbleMode", table: "fumbleTable", npc: "fumbleNpc", off: "off" });
    expect(FUMBLE_MODES).toEqual(["off", "choice", "table"]);
  });
  it("each table marks its own chat message and has its own texts", () => {
    expect(RULE_TABLES.hit.flag).not.toBe(RULE_TABLES.miss.flag);
    expect(RULE_TABLES.hit.text).not.toBe(RULE_TABLES.miss.text);
  });
});

describe("tableModeFor: the mode that applies to one attacker", () => {
  for ( const kind of ["hit", "miss"] ) {
    const { off } = RULE_TABLES[kind];
    it(`${kind}: a player character gets the setting's mode`, () => {
      for ( const mode of RULE_TABLES[kind].modes ) expect(tableModeFor(kind, { mode, isCharacter: true, npc: false })).toBe(mode);
    });
    it(`${kind}: an NPC stays "${off}" with the NPC box unticked`, () => {
      expect(tableModeFor(kind, { mode: "table", isCharacter: false, npc: false })).toBe(off);
      expect(tableModeFor(kind, { mode: "choice", isCharacter: false, npc: false })).toBe(off);
    });
    it(`${kind}: an NPC gets the mode with the NPC box ticked (the GM decides)`, () => {
      expect(tableModeFor(kind, { mode: "table", isCharacter: false, npc: true })).toBe("table");
      expect(tableModeFor(kind, { mode: "choice", isCharacter: false, npc: true })).toBe("choice");
    });
    it(`${kind}: an unknown mode reads as "${off}"`, () => {
      expect(tableModeFor(kind, { mode: "bogus", isCharacter: true, npc: true })).toBe(off);
      expect(tableModeFor(kind, { mode: undefined, isCharacter: true, npc: true })).toBe(off);
    });
  }
  it("the modes do not cross: 'standard' is not a fumble mode, 'off' not a critical mode", () => {
    expect(tableModeFor("miss", { mode: "standard", isCharacter: true, npc: false })).toBe("off");
    expect(tableModeFor("hit", { mode: "off", isCharacter: true, npc: false })).toBe("standard");
  });
  it("an unknown kind throws", () => {
    expect(() => tableModeFor("save", { mode: "table", isCharacter: true, npc: true })).toThrow();
  });
});

describe("parseTableRef: a table by name or by UUID", () => {
  it("empty → null", () => {
    expect(parseTableRef("")).toBeNull();
    expect(parseTableRef("   ")).toBeNull();
    expect(parseTableRef(null)).toBeNull();
  });
  it("a world table name: no UUID to try", () => {
    expect(parseTableRef("  Fumbles  ")).toEqual({ uuid: null, name: "Fumbles" });
  });
  it("a world or compendium UUID is tried first, the name kept as fallback", () => {
    expect(parseTableRef("RollTable.abcdefghijklmnop").uuid).toBe("RollTable.abcdefghijklmnop");
    expect(parseTableRef("Compendium.world.tables.RollTable.abcdefghijklmnop").uuid).toBe("Compendium.world.tables.RollTable.abcdefghijklmnop");
  });
});

describe("fumbleDraws: a natural 1 that stayed one, with a table mode", () => {
  it("draws on a natural 1 with 'table' or 'choice'", () => {
    expect(fumbleDraws({ isFumble: true }, "table")).toBe(true);
    expect(fumbleDraws({ isFumble: true }, "choice")).toBe(true);
  });
  it("never when off, or when a neighbour took it ('plain')", () => {
    expect(fumbleDraws({ isFumble: true }, "off")).toBe(false);
    expect(fumbleDraws({ isFumble: true }, "plain")).toBe(false);
  });
  it("never without a natural 1 (a plain miss, or a 1 turned by Heroic Inspiration / Peerless Aim)", () => {
    expect(fumbleDraws({ isFumble: false }, "table")).toBe(false);
    expect(fumbleDraws({}, "table")).toBe(false);
    expect(fumbleDraws(null, "table")).toBe(false);
  });
});

describe("criticalMode \"maxDice\" (#278)", () => {
  it("is a critical hit mode only, and a player character gets it", () => {
    expect(RULE_TABLES.hit.modes).toContain("maxDice");
    expect(RULE_TABLES.miss.modes).not.toContain("maxDice");
    expect(tableModeFor("hit", { mode: "maxDice", isCharacter: true, npc: false })).toBe("maxDice");
  });
  it("an NPC keeps the standard critical unless \"NPCs too\" is ticked", () => {
    expect(tableModeFor("hit", { mode: "maxDice", isCharacter: false, npc: false })).toBe("standard");
    expect(tableModeFor("hit", { mode: "maxDice", isCharacter: false, npc: true })).toBe("maxDice");
  });
});
