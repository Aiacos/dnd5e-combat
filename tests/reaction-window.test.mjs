/**
 * Reactions spec REA-10 (§418): every reaction offered goes through the same common window (`askReaction` → `handleReactionQuery`,
 * adapter/engine/reactions.mjs); no reaction has a window of its own. A construction rule, read in the source files.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "module", "scripts");
const files = (dir => {
  const out = [];
  const walk = d => {
    for ( const name of readdirSync(d) ) {
      const path = join(d, name);
      if ( statSync(path).isDirectory() ) walk(path);
      else if ( name.endsWith(".mjs") ) out.push(path);
    }
  };
  walk(dir);
  return out;
})(ROOT);
const source = new Map(files.map(f => [relative(ROOT, f).replaceAll("\\", "/"), readFileSync(f, "utf8")]));
const where = pattern => [...source].filter(([, text]) => pattern.test(text)).map(([file]) => file).sort();

const COMMON = "adapter/engine/reactions.mjs";

describe("REA-10 — one common reaction window", () => {
  it("the reaction window (class dnd5e-combat-reaction) is built in one place only", () => {
    expect(where(/["']dnd5e-combat-reaction["']/)).toEqual([COMMON]);
  });

  it("the reaction query has one handler, registered once", () => {
    expect(where(/CONFIG\.queries\[REACTION_QUERY\]\s*=/)).toEqual(["runtime/engine/reactions.mjs"]);
    expect(where(/export (async )?function handleReactionQuery\b/)).toEqual([COMMON]);
    expect(where(/export (async )?function askReaction\b/)).toEqual([COMMON]);
  });

  it("every caller of askReaction takes it from the common window's file", () => {
    const callers = where(/\baskReaction\(/).filter(f => f !== COMMON);
    expect(callers.length).toBeGreaterThan(0);
    for ( const file of callers ) expect(source.get(file), file).toMatch(/import\s*{[^}]*\baskReaction\b[^}]*}\s*from\s*["'][./]*adapter\/engine\/reactions\.mjs["']/);
  });

  // Engine differs from the sentence (2026-12-11): these files ask their own question (`askChoice`, the engine's generic choice window)
  // and then spend the Reaction themselves — Combat Inspiration's defence, roll bonuses paid with a Reaction (§94, Arcana lot 5 rerolls),
  // Shield Master's Interpose Shield (§133), a reflected spell (`saveReflect`, now in runtime/spells/save-reflect.mjs). Marked `fails` until the user decides whether the sentence
  // or the code changes: when no file is left, this test fails and the marker must go.
  it.fails("no reaction spends the Reaction after a question of its own (askChoice)", () => {
    const own = where(/\baskChoice\(/).filter(f => /reaction:\s*Math\.max\(0/.test(source.get(f)));
    expect(own).toEqual([]);
  });

  it("the reactions that do so today are exactly these (a new one fails here)", () => {
    const own = where(/\baskChoice\(/).filter(f => /reaction:\s*Math\.max\(0/.test(source.get(f)));
    expect(own).toEqual(["adapter/characters/inspiration.mjs", "runtime/characters/feats.mjs", "runtime/spells/save-reflect.mjs"]);
  });
});
