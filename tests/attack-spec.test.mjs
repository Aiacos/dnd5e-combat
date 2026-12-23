/**
 * Attack spec (prive/specs/ATTACK.md): proofs of sentences that had none, each with its opposite case where there is one. What is decided
 * in Foundry code is read here three ways: the generated settings reference (docs/reference/SETTINGS.md, kept fresh by
 * tests/reference.test.mjs), adapter files loaded with synthetic globals, and the order of calls in the source.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SCRIPTS = join(ROOT, "module", "scripts");
const read = path => readFileSync(join(SCRIPTS, path), "utf8");

/** One row of the generated settings reference: `{ scope, type, value, choices }`, or null. */
function settingRow(key) {
  const line = readFileSync(join(ROOT, "docs", "reference", "SETTINGS.md"), "utf8").split(/\r?\n/).find(l => l.startsWith(`| \`${key}\` |`));
  if ( !line ) return null;
  const cells = line.split("|").slice(1, -1).map(c => c.trim());
  return { scope: cells[2], type: cells[3], value: cells[4].replace(/`/g, ""), choices: cells[5] };
}

describe("ATK-03 — the basic attack on a click is a per-player setting, off by default", () => {
  it("clickToAttack: client scope (each player), \"off\" by default, choices always / combat / off", () => {
    expect(settingRow("clickToAttack")).toEqual({ scope: "client", type: "String", value: "\"off\"", choices: "always, combat, off" });
  });
  it("opposite: the GM's own left click never attacks (it stays the core's selection)", () => {
    const source = read("ui/click-attack.mjs");   // moved out of ui/pointer-mouse.mjs with §813
    const applies = source.slice(source.indexOf("function clickAttackApplies"), source.indexOf("export function clickAttacks"));
    expect(applies).toMatch(/if \( game\.user\.isGM \) return false;/);
    expect(applies).toMatch(/clickAttackAllowed\(\)/);
  });
});

describe("house options are off by default (ATK-110, ATK-182)", () => {
  it("chatRows (one row per target): a world setting, off by default", () => {
    expect(settingRow("chatRows")).toMatchObject({ scope: "world", type: "Boolean", value: "false" });
  });
  it("criticalNpc (the critical table for the GM's creatures too): a world setting, off by default", () => {
    expect(settingRow("criticalNpc")).toMatchObject({ scope: "world", type: "Boolean", value: "false" });
  });
});

describe("ATK-100 — the verdict waits for the end of the 3D dice", () => {
  const source = read("runtime/engine/engine-messages.mjs");
  const body = source.slice(source.indexOf("export async function onAttackMessage"));
  it("an attack roll with targets waits for its dice before anything is judged or sent", () => {
    const wait = body.indexOf("await waitForDice(message)");
    expect(wait).toBeGreaterThan(0);
    for ( const step of ["await enrich(", "dispatcher.send(", "dispatcher.open("] ) expect(body.indexOf(step), step).toBeGreaterThan(wait);
  });
  it("opposite: a roll with no target returns before the wait (nothing to show, nothing held)", () => {
    expect(body.indexOf("if ( !attack?.targets.length )")).toBeLessThan(body.indexOf("await waitForDice(message)"));
  });
});

/** Every engine file, by its path under module/scripts. */
const files = (() => {
  const out = new Map();
  const walk = d => {
    for ( const name of readdirSync(d) ) {
      const path = join(d, name);
      if ( statSync(path).isDirectory() ) walk(path);
      else if ( name.endsWith(".mjs") ) out.set(relative(SCRIPTS, path).replaceAll("\\", "/"), readFileSync(path, "utf8"));
    }
  };
  walk(SCRIPTS);
  return out;
})();

describe("ATK-130 — Finesse, Range and the ability of an attack are left to dnd5e", () => {
  const beforeAttack = [...files].filter(([, text]) => text.includes("route(\"dnd5e.preRollAttackV2\"")).map(([path]) => path);
  it("the engine listens before attack rolls in several files", () => {
    expect(beforeAttack.length).toBeGreaterThan(3);
  });
  it("none of them picks the ability, except Monk's Martial Arts (Dexterity with a Monk weapon, a class rule)", () => {
    // Since 2026-12-22 (project owner's decision), two more, neither a weapon property: the ability an enchantment offers (Shillelagh, the pact,
    // Bladesong), and Pole Strike, which attacks with the held weapon's.
    expect(beforeAttack.filter(path => /\bconfig\.ability\s*=/.test(files.get(path))).sort())
      .toEqual(["runtime/characters/monk.mjs", "runtime/characters/pole-strike.mjs", "runtime/effects/weapon-ability.mjs"]);
  });
  it("nothing in the engine reads the Finesse property to choose an ability", () => {
    const finesse = [...files].filter(([, text]) => /has\(\s*"fin"\s*\)/.test(text)).map(([path]) => path);
    for ( const path of finesse ) expect(files.get(path), path).not.toMatch(/ability\s*=/);
  });
});

describe("ATK-160 — the engine's Unarmed Strike", () => {
  let basicActionData;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.CONST ??= { ACTIVE_EFFECT_SHOW_ICON: { ALWAYS: 2 } };
    await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as turn-spec.test.mjs
    ({ basicActionData } = await import("../module/scripts/adapter/turn/basics.mjs"));
  });

  it("a weapon whose attack uses Strength and deals 1 + Strength bludgeoning damage", () => {
    const item = basicActionData("unarmed");
    expect(item.type).toBe("weapon");
    const activities = Object.values(item.system.activities);
    const attack = activities.find(a => a.type === "attack");
    expect(attack.attack).toMatchObject({ ability: "str", type: { value: "melee", classification: "unarmed" } });
    expect(attack.damage.includeBase).toBe(true);
    expect(item.system.damage.base).toMatchObject({ types: ["bludgeoning"], custom: { enabled: true, formula: "1 + @abilities.str.mod" } });
  });
  it("its Grapple / Shove option is a save of the target's Strength or Dexterity against a Strength DC (ATK-161)", () => {
    const save = Object.values(basicActionData("unarmed").system.activities).find(a => a.type === "save");
    expect(save.save).toMatchObject({ ability: ["str", "dex"], dc: { calculation: "str" } });
  });
});

describe("ATK-99 — cover is judged only on the scene the GM's canvas shows", () => {
  const sceneA = { id: "A" }, sceneB = { id: "B" };
  let canJudgeCover, setCoverAvailable;
  beforeAll(async () => {
    globalThis.CONFIG ??= {};
    globalThis.CONFIG.Canvas = { polygonBackends: { move: { testCollision: () => false } } };
    globalThis.canvas = { ready: true, scene: sceneA };
    ({ canJudgeCover, setCoverAvailable } = await import("../module/scripts/adapter/attack/cover.mjs"));
    setCoverAvailable(true);
  });

  it("the canvas shows the attack's scene: cover can be judged", () => {
    expect(canJudgeCover(sceneA)).toBe(true);
  });
  it("opposite: the GM's canvas shows another scene, or is being redrawn: not judged", () => {
    expect(canJudgeCover(sceneB)).toBe(false);
    globalThis.canvas.ready = false;
    expect(canJudgeCover(sceneA)).toBe(false);
    globalThis.canvas.ready = true;
  });
  it("then the GM is warned before the targets are judged", () => {
    const source = read("runtime/engine/engine.mjs");
    const enrich = source.slice(source.indexOf("export async function enrich"));
    const check = enrich.indexOf("if ( !canJudgeCover(origin.parent) )");
    expect(check).toBeGreaterThan(0);
    expect(enrich.indexOf("ui.notifications.warn(loc(\"AbriNonEvalue\"")).toBeGreaterThan(check);
    expect(enrich.indexOf("for ( const target of targets )")).toBeGreaterThan(check);
  });
});

describe("ATK-51 — for a player, cover counts only the creatures that player sees", () => {
  let coverBodies;
  beforeAll(async () => {
    ({ coverBodies } = await import("../module/scripts/adapter/attack/cover.mjs"));
  });
  // Each on its own square of one row (attacker, seen, unseen, target): no two share a space.
  const creature = (id, visible, column) => ({ id, hidden: false, flags: {}, _source: { level: null, x: column * 100, y: 0, width: 1, height: 1 },
    getFlag: () => null, object: { isVisible: visible },
    actor: { type: "npc", flags: {}, statuses: new Set(), system: { traits: { size: "med" } } } });
  const scene = () => {
    const attacker = creature("attacker", true, 0), target = creature("target", true, 3);
    const seen = creature("seen", true, 1), unseen = creature("unseen", false, 2);
    const tokens = [attacker, target, seen, unseen];
    const parent = { grid: { size: 100, sizeX: 100, sizeY: 100, distance: 5 }, tokens: Object.assign(tokens, { get: id => tokens.find(t => t.id === id) }) };
    for ( const t of tokens ) t.parent = parent;
    return { attacker, target };
  };

  it("seen only: a creature this client does not see gives no cover", () => {
    const { attacker, target } = scene();
    expect(coverBodies(attacker, target, true).map(t => t.id)).toEqual(["seen"]);
  });
  it("opposite: for the GM (everything), both creatures count", () => {
    const { attacker, target } = scene();
    expect(coverBodies(attacker, target, false).map(t => t.id)).toEqual(["seen", "unseen"]);
  });
  it("a creature sharing the target's or the attacker's space is not between them (audit 2026-12-17)", () => {
    const { attacker, target } = scene();
    const [, , seen, unseen] = attacker.parent.tokens;
    seen._source.x = 300;     // on the target's square
    unseen._source.x = 0;     // on the attacker's square
    expect(coverBodies(attacker, target, false).map(t => t.id)).toEqual([]);
  });
  it("the chance to hit, the cover preview and the attack line ask for seen only when the user is not the GM", () => {
    for ( const file of ["adapter/attack/hitchance.mjs", "adapter/attack/cover-preview.mjs", "adapter/attack/attack-line.mjs"] ) {
      expect(read(file)).toMatch(/seenOnly(: |\s*=\s*)!game\.user\?\.isGM/);
    }
  });
});
