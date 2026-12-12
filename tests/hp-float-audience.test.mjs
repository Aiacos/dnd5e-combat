import { describe, it, expect } from "vitest";
import { HP_AUDIENCES, hpChangeSilent, hpFloatShown, isBarEdit } from "../module/scripts/core/table/float-text.mjs";
import { hpByEngine, MODULE_ID } from "../module/scripts/constants.mjs";

describe("floating hit point numbers: who sees them", () => {
  it("three audiences, everyone by default", () => {
    expect(HP_AUDIENCES).toEqual(["all", "gm", "none"]);
    expect(hpFloatShown({ source: "applied" })).toBe(true);
  });

  it("everyone: players and GMs see damage applied from a card", () => {
    expect(hpFloatShown({ audience: "all", viewerIsGM: false, byGM: true, source: "applied" })).toBe(true);
    expect(hpFloatShown({ audience: "all", viewerIsGM: true, byGM: true, source: "applied" })).toBe(true);
  });

  it("GMs only: the player's client shows nothing, the GM's does", () => {
    expect(hpFloatShown({ audience: "gm", viewerIsGM: false, byGM: true, source: "applied" })).toBe(false);
    expect(hpFloatShown({ audience: "gm", viewerIsGM: true, byGM: true, source: "applied" })).toBe(true);
  });

  it("nobody: no client shows the number", () => {
    expect(hpFloatShown({ audience: "none", viewerIsGM: true, byGM: false, source: "applied" })).toBe(false);
    expect(hpFloatShown({ audience: "none", viewerIsGM: false, byGM: false, source: "applied" })).toBe(false);
  });

  it("a GM's change by hand (sheet) or through the token bar is silent for everyone", () => {
    for ( const source of [null, "bar"] ) {
      expect(hpFloatShown({ audience: "all", viewerIsGM: false, byGM: true, source })).toBe(false);
      expect(hpFloatShown({ audience: "all", viewerIsGM: true, byGM: true, source })).toBe(false);
    }
  });

  it("the GM's applyDamage from a card or a rule, and the engine's marked updates, still show", () => {
    expect(hpFloatShown({ audience: "all", byGM: true, source: "applied" })).toBe(true);
    expect(hpFloatShown({ audience: "all", byGM: true, source: "engine" })).toBe(true);
  });

  it("a player's own change by hand is not muted by the GM switch", () => {
    expect(hpFloatShown({ audience: "all", byGM: false, source: null })).toBe(true);
    expect(hpFloatShown({ audience: "all", byGM: false, source: "bar" })).toBe(true);
  });

  it("with the switch off, the GM's manual changes show as before", () => {
    expect(hpFloatShown({ audience: "all", byGM: true, source: null, gmSilent: false })).toBe(true);
    expect(hpFloatShown({ audience: "gm", viewerIsGM: false, byGM: true, source: null, gmSilent: false })).toBe(false);
  });
});

describe("hit point changes the table must not notice (hook dnd5e-combat.hpChange)", () => {
  it("a GM's change by hand or through the token bar is silent while the switch is on", () => {
    expect(hpChangeSilent({ byGM: true, source: null })).toBe(true);
    expect(hpChangeSilent({ byGM: true, source: "bar" })).toBe(true);
    expect(hpChangeSilent({ byGM: true, source: null, gmSilent: false })).toBe(false);
  });
  it("damage applied from a card or a rule, an engine update, or a player's change is never silent", () => {
    expect(hpChangeSilent({ byGM: true, source: "applied" })).toBe(false);
    expect(hpChangeSilent({ byGM: true, source: "engine" })).toBe(false);
    expect(hpChangeSilent({ byGM: false, source: null })).toBe(false);
    expect(hpChangeSilent()).toBe(false);
  });
  it("agrees with the floating number: silent means never shown, whatever the audience", () => {
    for ( const audience of HP_AUDIENCES ) for ( const source of ["applied", "bar", "engine", null] ) for ( const byGM of [true, false] ) {
      if ( hpChangeSilent({ byGM, source }) ) expect(hpFloatShown({ audience, viewerIsGM: true, byGM, source })).toBe(false);
    }
  });
});

describe("floating hit point numbers: how the change came", () => {
  it("Foundry's token HP bar: a bare number with isDelta and no message", () => {
    expect(isBarEdit({ isDelta: true, ignore: true })).toBe(true);
    expect(isBarEdit({ isDelta: false, ignore: true })).toBe(true);
  });
  it("a chat card passes its message, the engine passes no isDelta", () => {
    expect(isBarEdit({ isDelta: true, origin: {} })).toBe(false);
    expect(isBarEdit({ isDelta: true, originatingMessage: {} })).toBe(false);
    expect(isBarEdit({})).toBe(false);
    expect(isBarEdit(undefined)).toBe(false);
  });
  it("hpByEngine marks the update options without losing the others", () => {
    expect(hpByEngine()).toEqual({ [MODULE_ID]: { hpByEngine: true } });
    expect(hpByEngine({ dnd5e: { concentrationCheck: false }, [MODULE_ID]: { x: 1 } }))
      .toEqual({ dnd5e: { concentrationCheck: false }, [MODULE_ID]: { x: 1, hpByEngine: true } });
  });
});

describe("guardian: the engine's direct hit point writes carry hpByEngine", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = fileURLToPath(new URL("../module/scripts/", import.meta.url));
  const files = [];
  const walk = dir => {
    for ( const e of readdirSync(dir, { withFileTypes: true }) ) {
      const path = join(dir, e.name);
      if ( e.isDirectory() ) walk(path);
      else if ( e.name.endsWith(".mjs") ) files.push(path);
    }
  };
  walk(root);
  it("every `update({ \"system.attributes.hp.…\" … })` passes hpByEngine(…) (else a GM-side write reads as a manual edit and goes silent)", () => {
    const bare = [];
    let seen = 0;
    for ( const file of files ) {
      const text = readFileSync(file, "utf8");
      for ( const m of text.matchAll(/\.update\(\{\s*"system\.attributes\.hp\./g) ) {
        seen++;
        const end = text.indexOf(");", m.index);
        if ( !text.slice(m.index, end).includes("hpByEngine(") ) bare.push(`${file.split(/[\/]scripts[\/]/)[1]}:${text.slice(0, m.index).split("\n").length}`);
      }
    }
    expect(seen).toBeGreaterThan(10);
    expect(bare).toEqual([]);
  });
});
