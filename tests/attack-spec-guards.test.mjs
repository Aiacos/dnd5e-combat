/**
 * Attack spec (prive/specs/ATTACK.md): a sentence the engine does not follow today (2026-12-11). Nothing in module/ changes here: the
 * guard marks the target `fails` and holds today's behaviour, so the gap cannot grow unseen. When the code changes, the `fails` test
 * passes, fails as a marker, and must become an ordinary test.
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

  // Engine differs: the key that remembers the notice holds the attack mode (`rangeProblems`, runtime/turn/turn.mjs: `${attackMode ?? ""}`).
  // The range is assessed at the use with no mode (`assessRange(activity)`) and again after the roll window with the roll's mode
  // (`onPostAttackRollConfiguration`): two keys, so the first attack at long range shows the notice twice (seen on the bench, scenario
  // attaque-spec-jet step 4). The next attack within a minute shows none.
  it.fails("the remembered notice does not depend on the attack mode", () => {
    expect(body("assessRange")).toMatch(/acknowledged\(withoutMode\(key\)\)/);
  });

  it("today: the key holds the mode, and the range is assessed at the use (no mode) and at the roll (its mode)", () => {
    expect(body("rangeProblems")).toContain("key: `${activity.uuid}|${attackMode ?? \"\"}|");
    expect(turn).toContain("const range = assessRange(activity);");
    expect(body("onPostAttackRollConfiguration")).toContain("assessRange(activity, options.attackMode ?? null)");
  });
});
