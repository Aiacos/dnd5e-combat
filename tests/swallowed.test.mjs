/**
 * Swallowed errors (wave B of the structure audit, 2026-12-07): in adapter/, runtime/ and ui/, an error the code catches and gets past
 * goes through `logQuiet` / `quietOr` (quiet.mjs: silent in game, listed by the debugger). An expected one, of no interest (a document
 * another client already deleted, a display for a player who left), keeps its silent catch with a `// silent: <why>` comment on the
 * same line; an empty `catch {}` block says why in a comment. core/ never swallows an error (its few fallbacks parse input).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../module/scripts");
const files = dir => readdirSync(join(ROOT, dir)).flatMap(f => statSync(join(ROOT, dir, f)).isDirectory() ? files(`${dir}/${f}`)
  : (f.endsWith(".mjs") ? [`${dir}/${f}`] : []));
const ALL = ["adapter", "runtime", "ui"].flatMap(files);

/** A `.catch` whose handler drops the error: `() => {}`, `() => null`, `() => false`, `() => []`, `() => ""`. */
const SILENT_PROMISE = /\.catch(?:\?\.)?\(\s*\(\s*\)\s*=>\s*(?:\{\s*\}|null|false|undefined|\[\]|"")\s*\)/;
/** A `catch` block with nothing in it, not even a comment. */
const EMPTY_BLOCK = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g;

describe("swallowed errors", () => {
  it("a silent .catch says why on its line (« // silent: … »), otherwise it is .catch(logQuiet)", () => {
    const bad = [];
    for ( const file of ALL ) {
      readFileSync(join(ROOT, file), "utf8").split("\n").forEach((line, i) => {
        if ( SILENT_PROMISE.test(line) && !/\/\/\s*silent:/.test(line) ) bad.push(`module/scripts/${file}:${i + 1} — ${line.trim()}`);
      });
    }
    expect(bad, "use .catch(logQuiet) / .catch(quietOr(x)), or add « // silent: <why> »").toEqual([]);
  });

  it("no empty catch block", () => {
    const bad = [];
    for ( const file of ALL ) {
      const code = readFileSync(join(ROOT, file), "utf8");
      for ( const m of code.matchAll(EMPTY_BLOCK) ) bad.push(`module/scripts/${file}:${code.slice(0, m.index).split("\n").length}`);
    }
    expect(bad, "catch(err) { logQuiet(err); }, or a comment saying why the error is expected").toEqual([]);
  });

  it("core/ does not use logQuiet (it only imports core/)", () => {
    const users = files("core").filter(file => /\blogQuiet\b|\bquietOr\b/.test(readFileSync(join(ROOT, file), "utf8")));
    expect(users).toEqual([]);
  });
});
