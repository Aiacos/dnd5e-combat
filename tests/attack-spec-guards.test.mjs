/**
 * Attack spec (prive/specs/ATTACK.md): a sentence the engine did not follow (2026-12-11), held by a guard. ATK-17 was fixed on
 * 2026-12-16 (issue #400): its block now holds the target.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const turn = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "turn", "turn.mjs"), "utf8");
const body = name => {
  const start = turn.indexOf(`function ${name}(`);
  return turn.slice(start, turn.indexOf("\n}\n", start));
};

describe("ATK-17 — an attack at long range: the player sees the notice once", () => {
  it("the notice is given by assessRange, then the range is marked as told", () => {
    const assess = body("assessRange");
    expect(assess).toMatch(/ui\.notifications\.info\(loc\("PorteeLongue"/);
    expect(assess).toMatch(/acknowledge\(key\)/);
  });

  // Issue #400, fixed 2026-12-16: the range is assessed at the use with no mode (`assessRange(activity)`) and again after the roll
  // window with the roll's mode (`onPostAttackRollConfiguration`). The key that skips the whole check keeps the mode (a thrown mode
  // changes the range), but the notice is remembered without it: the first attack at long range is told once (scenario
  // issue-400-long-range-notice).
  it("the remembered notice does not depend on the attack mode", () => {
    expect(body("assessRange")).toMatch(/acknowledged\(withoutMode\(key\)\)/);
  });

  it("the range is still assessed at the use (no mode) and at the roll (its mode), with the mode in the full key", () => {
    expect(body("rangeProblems")).toContain("key: `${activity.uuid}|${attackMode ?? \"\"}|");
    expect(turn).toContain("const range = assessRange(activity);");
    expect(body("onPostAttackRollConfiguration")).toContain("assessRange(activity, options.attackMode ?? null)");
  });
});
