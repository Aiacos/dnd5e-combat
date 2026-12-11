/**
 * Spells spec (prive/specs/SPELLS.md): the facts of two sentences that live in Foundry-bound files, read from the source (2026-12-11).
 * The behaviour itself is played by the bench scenarios the page cites.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = path => readFileSync(join(import.meta.dirname, "..", "module", "scripts", path), "utf8");

describe("SPL-72 — Legendary Resistance setting", () => {
  const basics = source("runtime/turn/basics.mjs");
  const block = basics.slice(basics.indexOf("\"legendaryResistance\""), basics.indexOf("});", basics.indexOf("\"legendaryResistance\"")));

  it("a world setting whose default is \"ask\", with always and never as the other choices", () => {
    expect(block).toMatch(/scope: "world"/);
    expect(block).toMatch(/default: "ask"/);
    for ( const choice of ["ask", "always", "never"] ) expect(block).toMatch(new RegExp(`\\b${choice}: "DND5ECOMBAT`));
  });

  it("opposite: the default is neither always nor never", () => {
    expect(block).not.toMatch(/default: "(always|never)"/);
  });
});

describe("SPL-82 — the Concentration roll window lasts 40 seconds", () => {
  const adapter = source("adapter/spells/concentration.mjs");
  const runtime = source("runtime/spells/concentration.mjs");

  it("the player's query is bounded by CONCENTRATION_TIMEOUT, 40 000 ms", () => {
    expect(adapter).toMatch(/export const CONCENTRATION_TIMEOUT = 40000;/);
    expect(runtime).toMatch(/timeout: CONCENTRATION_TIMEOUT/);
  });

  it("opposite: no other duration is given to that query", () => {
    expect(runtime).not.toMatch(/CONCENTRATION_QUERY[^;]*timeout: \d/);
  });
});
