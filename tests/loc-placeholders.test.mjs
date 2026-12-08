/**
 * Issue #287: standing up from the token menu showed "undefined stands up (undefined HP)" — `loc("Relever.Fait")` was called without
 * the {name} / {hp} its string expects (that key is the return to HP of runtime/health/rise.mjs). Guard: no `loc("Key")` call without values
 * may name a string that has placeholders.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const en = JSON.parse(readFileSync("module/lang/en.json", "utf8"));
const files = [];
const walk = dir => {
  for ( const entry of readdirSync(dir, { withFileTypes: true }) ) {
    const path = join(dir, entry.name);
    if ( entry.isDirectory() ) walk(path);
    else if ( path.endsWith(".mjs") ) files.push(path);
  }
};
walk("module/scripts");

describe("issue #287: a string with placeholders is never localized without its values", () => {
  it("no loc(\"Key\") call without data names a string with {placeholders}", () => {
    const bad = [];
    for ( const file of files ) {
      const source = readFileSync(file, "utf8");
      for ( const [, key] of source.matchAll(/\bloc\("([\w.-]+)"\)/g) ) {
        const text = en[`DND5ECOMBAT.${key}`];
        if ( text && /\{\w+\}/.test(text) ) bad.push(`${file}: ${key} → ${text}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("standing up has its own key, with the creature's name only, in every language", () => {
    for ( const lang of ["en", "fr", "it", "pt-BR"] ) {
      const strings = JSON.parse(readFileSync(`module/lang/${lang}.json`, "utf8"));
      const text = strings["DND5ECOMBAT.Relever.Debout"];
      expect(text, lang).toBeTruthy();
      expect(text.match(/\{\w+\}/g), lang).toEqual(["{name}"]);
    }
    const prone = readFileSync("module/scripts/runtime/movement/prone.mjs", "utf8");
    expect(prone).toMatch(/loc\("Relever\.Debout", \{ name: /);
    expect(prone).not.toMatch(/loc\("Relever\.Fait"/);
  });
});
