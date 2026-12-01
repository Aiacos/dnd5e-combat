import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { handledCodes, HANDLED_CODES, HANDLED_IDENTIFIERS } from "../module/scripts/core/content/handled.mjs";

/**
 * What the engine handles for an item in its own code (core/content/handled.mjs), reported by the verdict so that an item DAS
 * handles is never shown as "no rule".
 */
const ROOT = "module/scripts";
function filesOf(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesOf(path) : (path.endsWith(".mjs") ? [path] : []);
  });
}

describe("items the engine handles in its own code", () => {
  it("every identifier the code reads by name is listed, with a known code", () => {
    const read = new Set();
    for ( const file of filesOf(ROOT).filter(f => !f.replaceAll("\\", "/").includes("/content/")) ) {
      for ( const m of readFileSync(file, "utf8").matchAll(/identifierOf\([^)]*\)\.id === "([a-z0-9-]+)"/g) ) read.add(m[1]);
    }
    expect(read.size).toBeGreaterThan(5);
    expect([...read].filter(id => !(id in HANDLED_IDENTIFIERS))).toEqual([]);
    expect(Object.values(HANDLED_IDENTIFIERS).filter(code => !HANDLED_CODES.includes(code))).toEqual([]);
  });

  it("each code has its label in English and French", () => {
    for ( const lang of ["en", "fr"] ) {
      const strings = JSON.parse(readFileSync(`module/lang/${lang}.json`, "utf8"));
      expect(HANDLED_CODES.filter(code => !strings[`DND5ECOMBAT.Verdict.Gere.${code}`]), lang).toEqual([]);
    }
  });

  it("reads the facts it is given, each code once, in a stable order", () => {
    expect(handledCodes({})).toEqual([]);
    expect(handledCodes({ identifier: "extra-attack" })).toEqual(["extraAttack"]);
    expect(handledCodes({ identifier: "multiattack", multiattack: true })).toEqual(["multiattack"]);
    expect(handledCodes({ escape: true, basicAction: true, legendaryResistance: true })).toEqual(["basicAction", "legendaryResistance", "escape"]);
    expect(handledCodes({ activities: ["cast", "cast"] })).toEqual(["castSpells"]);
    expect(handledCodes({ activities: ["cast", "attack"] })).toEqual([]);
    expect(handledCodes({ identifier: "frost-wave", activities: [] })).toEqual([]);
  });
});
