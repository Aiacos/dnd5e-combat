/**
 * Damage spec (prive/specs/DAMAGE.md): a sentence the engine does not follow today (2026-12-11). Nothing in module/ changes here: the
 * guard marks the target `fails` and holds today's behaviour, so the gap cannot change unseen. When the user decides (the sentence or
 * the code changes), the `fails` test passes, fails as a marker, and must become an ordinary test or be removed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const COMMANDS = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "engine", "engine-commands.mjs"), "utf8");
/** The damage an effect's repeated save carries (`resave.onFail`, §19.6), from its guard to the end of its loop. */
const failDamage = COMMANDS.slice(COMMANDS.indexOf("const failDamage = async t =>"), COMMANDS.indexOf("const failExhaustion"));

describe("DAM-47 — damage carried by an effect's repeated save follows the half-on-success rule", () => {
  it("the repeated save's damage is found where the apply command plays it", () => {
    expect(failDamage).toMatch(/resave\.onFail\.steps/);
  });

  // Engine differs: runtime/engine/engine-commands.mjs `failDamage` returns at once on a successful repeated save
  // (`t.save.success === true`) and deals each `resave.onFail` step whole (no multiplier passed to `inflict`); a step there may not
  // carry `onSave` (core/content/steps.mjs: "onSave" requires failedSave as the only moment). Journal §19 says the same: "only on a
  // failure". The sentence or the code has to change.
  it.fails("a successful repeated save still deals half of a step marked onSave half", () => {
    expect(failDamage).not.toMatch(/\(t\.save\.success === true\) \) return;/);
    expect(failDamage).toMatch(/multiplier/);
  });

  it("today: nothing on a success, the whole damage on a failure", () => {
    expect(failDamage).toMatch(/if \( !resave\.onFail \|\| !t\.save \|\| \(t\.save\.success === true\) \) return;/);
    expect(failDamage).not.toMatch(/multiplier/);
  });
});
