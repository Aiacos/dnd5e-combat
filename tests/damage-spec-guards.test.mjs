/**
 * Damage spec (prive/specs/DAMAGE.md): sentences the engine does not follow today (2026-12-11). Nothing in module/ changes here: the
 * guard marks the target `fails` and holds today's behaviour, so the gap cannot change unseen. When the user decides (the sentence or
 * the code changes), the `fails` test passes, fails as a marker, and must become an ordinary test or be removed.
 * DAM-55 was fixed through the spec on 2026-12-11 (issue #397): its block now holds the target.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const DEATH = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "health", "death.mjs"), "utf8");
const CORRECTION = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "table", "correction.mjs"), "utf8");
/** The correction's damage roll (§396), from `rollDamage` to `damagesFor`. */
const rollDamage = CORRECTION.slice(CORRECTION.indexOf("async function rollDamage("), CORRECTION.indexOf("function damagesFor("));
/** The undo (§396 bis), from `undoCorrection` to the next function. */
const undoCorrection = CORRECTION.slice(CORRECTION.indexOf("export async function undoCorrection("), CORRECTION.indexOf("function onPreUse("));

describe("DAM-54 — the GM's correction plays a Critical Hit with its doubled dice", () => {
  it("the correction's damage roll is found and is told the outcome", () => {
    expect(rollDamage).toMatch(/getDamageConfig\(\{ isCritical: critical \}\)/);
  });

  // Engine differs: runtime/table/correction.mjs `rollDamage` (about lines 72–81) passes `isCritical` to `getDamageConfig` only; dnd5e
  // reads it from each roll's `options.isCritical`, which its roll window sets (dnd5e.mjs DamageRoll `_finalizeConfig` /
  // `applyKeybindings`) and which `DamageRoll.fromConfig(r, config)` never receives here. Seen on the bench (scenario
  // `damage-gm-correction`): Ray of Frost at maximum, 16 as a hit and 16 as a Critical Hit.
  it.fails("each roll is marked critical before it is evaluated", () => {
    expect(rollDamage).toMatch(/options[^;]*isCritical/);
  });

  it("today: the rolls are built from dnd5e's configuration as they are", () => {
    expect(rollDamage).toMatch(/CONFIG\.Dice\.DamageRoll\.fromConfig\(r, config\)/);
    expect(rollDamage).not.toMatch(/options[^;]*isCritical/);
  });
});

describe("DAM-55 — undoing a correction puts back what it changed, a creature it dropped to 0 included", () => {
  // Issue #397, fixed 2026-12-11: the undo used to delete Dead / Unconscious itself right after writing the Hit Points back, while
  // those Hit Points made the marks' owners delete them too; the second deletion threw and skipped the steps after it.
  it("the undo writes the Hit Points back and leaves Dead and Unconscious to their owners", () => {
    expect(undoCorrection).toMatch(/"system\.attributes\.hp\.value"/);
    expect(undoCorrection).not.toMatch(/toggleStatusEffect|deleteEmbeddedDocuments|undo\.statuses/);
  });

  it("Hit Points back above 0 take the engine's Dead and Unconscious off", () => {
    expect(DEATH).toMatch(/route\("updateActor"[\s\S]*?if \( hp > 0 \) return clearDeathMarks\(actor\);/);
  });

  it("after the Hit Points, the undo still takes the effects, zone and concentration off, refunds and marks the card", () => {
    const after = undoCorrection.slice(undoCorrection.indexOf("hpByEngine()"));
    for ( const step of ["undo.effects", "undo.regions", "undo.concentration", "activity.refund", "\"correctionUndone\", true"] ) {
      expect(after).toContain(step);
    }
  });
});
