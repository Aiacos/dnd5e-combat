/**
 * A text with `{variables}` must be given its data. `loc("Key")` with the key alone, for a text that reads "{name} stands up
 * ({hp} HP)", shows the braces as they are (issue #287: the notice of a creature standing up from Prone). Reads every call
 * `loc("…")` with a single literal argument under module/scripts and checks the English text of its key has no variable.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const EN = JSON.parse(readFileSync(join(ROOT, "module/lang/en.json"), "utf8"));
const sources = dir => readdirSync(dir).sort().flatMap(name => {
  const full = join(dir, name);
  return statSync(full).isDirectory() ? sources(full) : (name.endsWith(".mjs") ? [full] : []);
});

/** The calls `loc("Key")` of a source text whose key's text has variables: `[{ key, text }]`. */
export function callsWithoutData(source, texts) {
  return Array.from(source.matchAll(/\bloc\(\s*"([\w.]+)"\s*\)/g), m => ({ key: m[1], text: texts[`DND5ECOMBAT.${m[1]}`] }))
    .filter(c => (typeof c.text === "string") && /\{\w+\}/.test(c.text));
}

describe("texts with variables are given their data", () => {
  it("finds a call with the key alone for a text that has variables", () => {
    const texts = { "DND5ECOMBAT.A.Done": "{name} stands up ({hp} HP)", "DND5ECOMBAT.A.Plain": "Stands up" };
    expect(callsWithoutData(`notice(token, loc("A.Done"), "gain"); loc("A.Plain"); loc("A.Done", { name, hp });`, texts))
      .toEqual([{ key: "A.Done", text: "{name} stands up ({hp} HP)" }]);
  });

  it("no call in module/scripts leaves a variable unfilled", () => {
    const found = sources(join(ROOT, "module/scripts")).flatMap(file => callsWithoutData(readFileSync(file, "utf8"), EN)
      .map(c => `${relative(ROOT, file).split(sep).join("/")}: loc("${c.key}") → "${c.text}"`));
    expect(found).toEqual([]);
  });
});
