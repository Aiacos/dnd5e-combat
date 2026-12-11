/**
 * Damage spec (prive/specs/DAMAGE.md): sentences the engine does not follow today (2026-12-11). Nothing in module/ changes here: the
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
  it("the undo writes the Hit Points back, then takes off Dead and Unconscious", () => {
    expect(undoCorrection.indexOf("system.attributes.hp.value")).toBeLessThan(undoCorrection.indexOf("toggleStatusEffect"));
  });

  // Engine differs: the Hit Points written back fire the engine's own `updateActor` (runtime/health/death.mjs, about line 56,
  // `clearDeathMarks`, adapter/health/death.mjs about lines 360–367), which deletes the engine's Dead at the same time as the undo's
  // `toggleStatusEffect(status, { active: false })` (runtime/table/correction.mjs about line 260). The second deletion throws
  // (« ActiveEffect "dnd5edead0000000" does not exist »), and the effects, concentration, consumption and the undone mark that follow
  // are left as they were. Seen twice on the bench (scenario `damage-gm-correction`).
  it.fails("taking off a state already removed by the engine does not stop the undo", () => {
    const loop = undoCorrection.slice(undoCorrection.indexOf("for ( const { actor: uuid, had }"), undoCorrection.indexOf("const remove = async"));
    expect(loop).toMatch(/catch|isDeleted|effects\.has/);
  });

  it("today: the states are toggled off directly after the Hit Points are written", () => {
    expect(undoCorrection).toMatch(/if \( !had\.includes\(status\) && actor\.statuses\.has\(status\) \) await actor\.toggleStatusEffect\(status, \{ active: false \}\);/);
  });
});
