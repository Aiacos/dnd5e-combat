/**
 * Damage spec (prive/specs/DAMAGE.md): proofs of sentences that had none or only a partial one, each with its opposite case. The rules
 * that live in core/ are played with synthetic data; where the rule is the place a runtime/adapter call sits in the flow (the order of
 * the reductions, the waits before applying, who executes), the source is read and the order checked, the way
 * tests/turn-spec-guards.test.mjs does. Default values are read from docs/reference/SETTINGS.md, generated from every
 * `game.settings.register` of the loaded module (tests/reference.test.mjs fails when it is stale).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { criticalExtraFormula } from "../module/scripts/core/attack/critical-dice.mjs";
import { open, advance, applicationPlan } from "../module/scripts/core/engine/action.mjs";
import { halveUnresisted, reduceDamageOfType } from "../module/scripts/core/damage/defenses.mjs";
import { RESOLUTION_BASE } from "./helpers.mjs";

const ROOT = join(import.meta.dirname, "..");
const read = path => readFileSync(join(ROOT, path), "utf8");

/** The defaults of the settings page: key → the default as written (`"off"`, `0`, `false`…). */
const DEFAULTS = Object.fromEntries(read("docs/reference/SETTINGS.md").split(/\r?\n/)
  .map(line => line.match(/^\| `([A-Za-z0-9]+)` \|[^|]*\|[^|]*\|[^|]*\| `([^`]*)` \|/)).filter(Boolean).map(m => [m[1], m[2]]));

/** The body of a function of a source file, from its declaration to the next top-level declaration. */
function body(path, name) {
  const text = read(path);
  const start = text.search(new RegExp(`(?:async\\s+)?(?:function\\s+${name}\\b|${name}\\s*\\()`));
  if ( start < 0 ) throw new Error(`${name} not found in ${path}`);
  const rest = text.slice(start + 1);
  const end = rest.search(/\n(?:export\s+)?(?:async\s+)?function\s|\n {2}async\s+\w+\(command/);
  return text.slice(start, (end < 0) ? undefined : start + 1 + end);
}
/** Index of each pattern in `text`, in order; -1 for a missing one. */
const positions = (text, patterns) => patterns.map(p => text.search(p));

const dice = (number, faces, extra={}) => ({ number, faces, modifiers: [], ...extra });
const op = operator => ({ operator });
const flat = number => ({ number });

describe("DAM-21 — bonus damage dice are doubled on a Critical Hit like the weapon's", () => {
  // A weapon hit (1d8 + 3) to which the engine added a bonus part (Sneak Attack 3d6, a smite 2d8): the extra critical part the engine
  // rolls apart for the Critical Hit targets (§545) holds every bonus die once more, never a flat bonus.
  it("Sneak Attack and smite dice added to the roll come once more in the critical part", () => {
    expect(criticalExtraFormula([dice(1, 8), op("+"), flat(3), op("+"), dice(3, 6, { flavor: "piercing" })])).toBe("1d8 + 3d6[piercing]");
    expect(criticalExtraFormula([dice(1, 8), op("+"), flat(3), op("+"), dice(2, 8, { flavor: "radiant" })])).toBe("1d8 + 2d8[radiant]");
  });
  it("opposite: a flat bonus part (Great Weapon Master's + Proficiency Bonus) is not doubled", () => {
    expect(criticalExtraFormula([dice(2, 6), op("+"), flat(4), op("+"), flat(3)])).toBe("2d6");
  });
});

describe("DAM-25 — the house options on Critical Hits are off by default", () => {
  it("critMargin 0, criticalTable empty, criticalNpc off, fumbleMode off, criticalMode standard", () => {
    expect([DEFAULTS.critMargin, DEFAULTS.criticalTable, DEFAULTS.criticalNpc, DEFAULTS.fumbleMode, DEFAULTS.criticalMode])
      .toEqual(["0", "\"\"", "false", "\"off\"", "\"standard\""]);
  });
  it("opposite: the switched-on values exist for the GM to choose (choice, table)", () => {
    const row = key => read("docs/reference/SETTINGS.md").split(/\r?\n/).find(l => l.startsWith(`| \`${key}\``));
    expect(row("criticalMode")).toMatch(/standard, choice, table/);
    expect(row("fumbleMode")).toMatch(/off, choice, table/);
  });
});

describe("DAM-03 — how Sneak Attack and Savage Attacker are offered by default", () => {
  it("sneakAttackMode is automatic, savageAttackerMode asks", () => {
    expect([DEFAULTS.sneakAttackMode, DEFAULTS.savageAttackerMode]).toEqual(["\"auto\"", "\"ask\""]);
  });
});

describe("DAM-30 — only the active GM writes; with no GM the engine stands aside", () => {
  it("the engine's resolutions (chat messages, areas) and the resume run on the active GM's client only", () => {
    const engine = read("module/scripts/runtime/engine/engine.mjs");
    expect(engine).toMatch(/const failure = \{ executor: true,/);
    expect(engine).toMatch(/route\("createChatMessage", [^\n]*\.\.\.failure/);
    expect(engine).toMatch(/route\("createRegion", [^\n]*\.\.\.failure/);
    expect(engine).toMatch(/route\("ready", resume, \{ executor: true/);
  });
  it("the executor is the active GM itself: no active GM, or another client, is not", () => {
    const shared = body("module/scripts/runtime/shared.mjs", "isExecutor");
    const isExecutor = new Function("game", `${shared.replace(/^export\s+/, "")}; return isExecutor();`);
    expect(isExecutor({ users: { activeGM: { isSelf: true } } })).toBe(true);
    expect(isExecutor({ users: { activeGM: null } })).toBe(false);
    expect(isExecutor({ users: { activeGM: { isSelf: false } } })).toBe(false);
  });
  it("the router skips an executor-only handler on a client that is not the executor", () => {
    expect(read("module/scripts/runtime/router.mjs")).toMatch(/if \( entry\.executor && !isExecutor\(\) \) continue;/);
  });
});

describe("DAM-33 — the content reductions come before dnd5e, in a fixed order", () => {
  const apply = body("module/scripts/adapter/engine/messages.mjs", "applyDamageToToken");
  it("ranged-weapon Resistance, then damage shields, then the reaction's flat reduction, then dnd5e's applyDamage", () => {
    const at = positions(apply, [/resistRangedWeapon\(actor, raw\)/, /applyDamageShields\(actor, ranged\.damages\)/,
      /shielded\.damages\.map\(/, /actor\.applyDamage\(damages,/]);
    expect(at.every(i => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("the order changes the result: 10 piercing halved (5), shield 1d4 rolled 3 (2), Deflect 5 (0) — the other way round leaves 1", () => {
    const hit = [{ type: "piercing", value: 10 }];
    const shielded = reduceDamageOfType(halveUnresisted(hit).damages, "piercing", 3).damages;
    expect(shielded[0].value).toBe(2);
    expect(Math.max(0, shielded[0].value - 5)).toBe(0);
    // Opposite order: Deflect first (10 − 5 = 5), the shield (2), then halved (1).
    const reversed = halveUnresisted(reduceDamageOfType([{ type: "piercing", value: 5 }], "piercing", 3).damages).damages;
    expect(reversed[0].value).toBe(1);
  });
});

describe("DAM-47 — a damage step follows the half-on-success rule", () => {
  const save = { ability: "con", dc: 15, onSave: "half", activity: "Act", chained: false };
  const T = n => ({ token: `T${n}`, actor: `A${n}`, name: `Target ${n}`, ac: 12 });
  it("a step marked onSave half reaches both targets, each knowing whether it saved", () => {
    const plan = { save, damage: null, effects: [], steps: [{ when: "always", type: "damage", formula: "2d6", damageType: "acid", onSave: "half" }] };
    let { resolution } = open({ ...RESOLUTION_BASE, plan, targets: [T(1), T(2)] });
    ({ resolution } = advance(resolution, { type: "saveRolled", actor: "A1", total: 20, messageId: "s1" }));
    ({ resolution } = advance(resolution, { type: "saveRolled", actor: "A2", total: 3, messageId: "s2" }));
    expect(applicationPlan(resolution).map(e => e.steps.map(s => s.saved))).toEqual([[true], [false]]);
  });
  it("the runtime deals a saved step half, a failed one whole, and a saved step without onSave nothing", () => {
    const part = read("module/scripts/runtime/engine/engine-commands.mjs").match(/const part = step\.saved \? \(\(step\.onSave === "half"\) \? 0\.5 : 0\) : 1;/);
    expect(part).not.toBeNull();
    const multiplier = step => (step.saved ? ((step.onSave === "half") ? 0.5 : 0) : 1);
    expect([multiplier({ saved: true, onSave: "half" }), multiplier({ saved: false, onSave: "half" }), multiplier({ saved: true })]).toEqual([0.5, 1, 0]);
  });
  it("the adapter sends an onSave half step to every target, not only to those who failed", () => {
    expect(read("module/scripts/adapter/engine/usage.mjs")).toMatch(/const stepWhen = \(outcomeDamage && \(step\.onSave === "half"\)\) \? "always" : when;/);
  });
});

describe("DAM-47 — the damage an effect's repeated save carries: whole on a failure, nothing on a success (§19.6)", () => {
  const commands = read("module/scripts/runtime/engine/engine-commands.mjs");
  /** `failDamage`: the damage of `resave.onFail`, from its declaration to the next helper. */
  const failDamage = commands.slice(commands.indexOf("const failDamage = async t =>"), commands.indexOf("const failExhaustion"));
  it("a failed repeated save deals each onFail step whole: no multiplier is passed", () => {
    expect(failDamage).toMatch(/for \( const step of resave\.onFail\.steps \?\? \[\] \)/);
    expect(failDamage).not.toMatch(/multiplier|0\.5/);
  });
  it("opposite: a successful (or missing) repeated save deals nothing", () => {
    expect(failDamage).toMatch(/if \( !resave\.onFail \|\| !t\.save \|\| \(t\.save\.success === true\) \) return;/);
    expect(commands).toMatch(/const onFailure = async t => \{ await failDamage\(t\); await failExhaustion\(t\); \};/);
  });
});

describe("DAM-52 — before applying, the engine waits for the 3D dice and the action's animation", () => {
  it("a damage message waits for its dice before the resolution moves on", () => {
    const handler = body("module/scripts/runtime/engine/engine-messages.mjs", "onDamageMessage");
    const at = positions(handler, [/await waitForDice\(message\);/, /offerHeroicDamage|damageRolled/]);
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[0]).toBeLessThan(at[1]);
  });
  it("the apply command waits for the animations before the first Hit Point is written", () => {
    const apply = read("module/scripts/runtime/engine/engine-commands.mjs");
    const start = apply.indexOf("async apply(command, carrier, resolution)");
    const at = positions(apply.slice(start), [/await waitForAnimations\(/, /applyDamageToToken\(/]);
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[0]).toBeLessThan(at[1]);
  });
  it("syncAnimations is on and animationWait is 3 seconds by default", () => {
    expect([DEFAULTS.syncAnimations, DEFAULTS.animationWait]).toEqual(["true", "3"]);
  });
});
