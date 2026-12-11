/**
 * Movement spec (prive/specs/MOVEMENT.md): a sentence the engine does not follow today (2026-12-11). Nothing in module/ changes here:
 * the guard marks the target `fails` and lists today's exceptions, so the gap cannot grow unseen. When the user decides and the code
 * changes, the `fails` test passes, fails as a marker, and must become an ordinary test.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "module", "scripts");
const files = (() => {
  const out = [];
  const walk = d => {
    for ( const name of readdirSync(d) ) {
      const path = join(d, name);
      if ( statSync(path).isDirectory() ) walk(path);
      else if ( name.endsWith(".mjs") ) out.push(path);
    }
  };
  walk(ROOT);
  return out;
})();
const source = new Map(files.map(f => [relative(ROOT, f).replaceAll("\\", "/"), readFileSync(f, "utf8")]));

/** The files outside core/ that look for "the nearest unoccupied space" (core/vision/plane.mjs `nearestFreeCell`). */
const callers = [...source.keys()].filter(f => !f.startsWith("core/") && /\bnearestFreeCell\(/.test(source.get(f))).sort();

/** Does the code right after the search tell the table (a notice, a chat line, a notification) when no space is found? */
function tellsWhenNone(file) {
  const text = source.get(file);
  const at = text.search(/\bnearestFreeCell\(/);
  const after = text.slice(at, at + 900);
  const none = after.match(/if \( !cell \) \{([\s\S]*?)\}/);
  return !!none && /\b(notice|say|ui\.notifications|ChatMessage)\b/.test(none[1]);
}

describe("MOV-114 — a creature that must land in the nearest unoccupied space is told when there is none", () => {
  it("the nearest unoccupied space is searched where a creature comes back on an occupied space (Banishment, the Ethereal Plane)", () => {
    expect(callers).toEqual(["runtime/spells/banish.mjs", "runtime/vision/ethereal.mjs"]);
  });

  // Engine differs: the creature is moved to the space at once, it is never offered (runtime/spells/banish.mjs `onDeleteEffect`, lines
  // 59-66; runtime/vision/ethereal.mjs `returnToken`, lines 184-190 — only Blink asks, §401, `handleNearSpace`). With no free space in
  // reach, Banishment says nothing and the Ethereal Plane writes a console line (`log`): nobody at the table is told.
  it.fails("with no free space in reach, every caller tells the table", () => {
    for ( const file of callers ) expect(tellsWhenNone(file), file).toBe(true);
  });

  it("today: no caller tells the table when no space is found", () => {
    expect(callers.filter(f => !tellsWhenNone(f))).toEqual(["runtime/spells/banish.mjs", "runtime/vision/ethereal.mjs"]);
  });
});
