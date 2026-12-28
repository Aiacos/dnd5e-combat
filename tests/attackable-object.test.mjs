import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { MODULE_ID } from "../module/scripts/constants.mjs";

/**
 * An object marked attackable (`flags.dnd5e-combat.attackable`: a destructible trap): hurt by what damages all that stands in a place
 * (AOE-221), left out of everything that speaks of creatures (AOE-222), no reaction of its own nor to it (REA-117), an observer never
 * (VIS-183). Its aim, its click and its menu: tests/stack-objects, click-attack, gm-token-menu; the combats: tests/object-combatants.
 */
vi.mock("../module/scripts/adapter/turn/turn.mjs", async importOriginal => ({ ...(await importOriginal()), distanceBetween: (a, b) => ({ value: Math.abs(a.x - b.x) }) }));
const fired = vi.hoisted(() => []);
vi.mock("../module/scripts/runtime/engine/reactions.mjs", async importOriginal => ({ ...(await importOriginal()), fireTargetWindow: (...args) => fired.push(args) }));

const kept = Object.fromEntries(["Hooks", "foundry", "game", "canvas", "CONFIG", "CONST"].map(k => [k, globalThis[k]]));
globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll() {} };
globalThis.foundry = { utils: { throttle: f => f, debounce: f => f, isNewerVersion: () => false, hasProperty: () => true } };
globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "dead" }, DND5E: {} };
globalThis.CONST = { TOKEN_DISPOSITIONS: { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 } };
globalThis.game = { user: { isGM: true }, users: [], settings: { get: () => null }, modules: new Map(), i18n: { localize: k => k, format: k => k } };
globalThis.canvas = { ready: true, scene: null, tokens: { controlled: [] } };
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

const { cannotBeStruck, isAttackableObject, isObjectToken } = await import("../module/scripts/adapter/movement/bodies.mjs");
const { caughtAround } = await import("../module/scripts/runtime/areas/bursts.mjs");
const { isAffectable } = await import("../module/scripts/runtime/areas/areas.mjs");
const { wouldTake } = await import("../module/scripts/adapter/areas/area-preview.mjs");
const { windowDropsNear } = await import("../module/scripts/runtime/engine/drop-windows.mjs");
const { askDamageGuardians, askSaveReactions } = await import("../module/scripts/runtime/engine/reactions.mjs");

const TRAP = { value: "custom", custom: "Trap" };
const token = (id, type, { mark=null, x=0, ...more }={}) => ({ id, uuid: id, name: id, x, y: 0, hidden: false, disposition: -1, _source: { x, y: 0, elevation: 0, level: null },
  flags: (mark === null) ? {} : { [MODULE_ID]: { attackable: mark } }, getFlag: () => undefined,
  actor: { type: "npc", items: [], effects: [], appliedEffects: [], statuses: new Set(), flags: {}, getFlag: () => undefined,
    system: { attributes: { hp: { value: 10, max: 10 } }, details: { type } } }, ...more });
const trap = (more={}) => token("trap", TRAP, more), guard = (more={}) => token("guard", { value: "humanoid" }, more);
const read = path => readFileSync(new URL(`../module/scripts/${path}`, import.meta.url), "utf8");

describe("the mark", () => {
  it("only `true`, only on an object; it stays an object", () => {
    expect(isAttackableObject(trap({ mark: true }))).toBe(true);
    expect(isObjectToken(trap({ mark: true }))).toBe(true);
    for ( const mark of [null, false, "true", 1] ) expect(isAttackableObject(trap({ mark }))).toBe(false);
    expect(isAttackableObject(guard({ mark: true }))).toBe(false);
    expect(isAttackableObject(null)).toBe(false);
  });
  it("an object nothing strikes: without the mark; a creature can always be struck", () => {
    expect(cannotBeStruck(trap())).toBe(true);
    expect(cannotBeStruck(trap({ mark: true }))).toBe(false);
    expect(cannotBeStruck(guard())).toBe(false);
  });
});

describe("AOE-221 — what damages all that stands in a place", () => {
  const around = (...others) => { const centre = guard(); const scene = { tokens: [centre, ...others], grid: { units: "ft" } }; for ( const t of scene.tokens ) t.parent = scene; return centre; };
  it("a burst around a target (Ice Knife) takes a marked trap within its radius; opposite: no mark, too far", () => {
    const caught = t => caughtAround(around(t), { radius: 5, units: "ft" }).map(c => c.id);
    expect(caught(trap({ mark: true, x: 5 }))).toEqual(["guard", "trap"]);
    expect(caught(trap({ x: 5 }))).toEqual(["guard"]);
    expect(caught(trap({ mark: true, x: 20 }))).toEqual(["guard"]);
  });
  it("a lasting area affects it; opposite: no mark, the sides the area spares", () => {
    expect(isAffectable(trap({ mark: true }), {})).toBe(true);
    expect(isAffectable(trap(), {})).toBe(false);
    expect(isAffectable(trap({ mark: true }), { affects: "ally", originDisposition: 1 })).toBe(false);
  });
  it("the area being aimed frames it and counts it; opposite: no mark", () => {
    const inside = { testInsideRegion: () => false };
    const asked = [];
    const scene = t => ({ tokens: [{ ...t, testInsideRegion: () => { asked.push(t.id); return inside.testInsideRegion(); } }] });
    wouldTake(null, {}, scene(trap()), { region: {} });
    expect(asked).toEqual([]);
    wouldTake(null, {}, scene(trap({ mark: true })), { region: {} });
    expect(asked).toEqual(["trap"]);
  });
  // Private functions deep in their resolutions: held on their source.
  it("the area's saving throws and damage, the blast and the burst of a smite ask the same predicate", () => {
    expect(read("adapter/rolls/saves.mjs")).toMatch(/candidates: region\.parent\.tokens\.filter\(t => t\.actor && !cannotBeStruck\(t\)/);
    expect(read("runtime/characters/smite.mjs")).toMatch(/caught = target\.parent\.tokens\.filter\([^;]*!cannotBeStruck\(o\)[^]*for \( const other of target\.parent\.tokens \) \{\s*if \( [^\n]*cannotBeStruck\(other\)/);
  });
});

describe("AOE-222 — marked or not, it is no creature", () => {
  const SCANS = {
    "adapter/areas/pick-targets.mjs": /isObjectToken\(token\)/,
    "runtime/areas/auras.mjs": /isObjectToken\(/,
    "runtime/areas/carried.mjs": /if \( !actor \|\| isObjectToken\(token\) \) return 0;/,
    "runtime/monsters/emanations.mjs": /isObjectToken\(/,
    "runtime/monsters/swallow.mjs": /isObjectToken\(/,
    "runtime/summons/pilot.mjs": /isObjectToken\(/,
    "runtime/effects/burning.mjs": /isObjectToken\(/
  };
  for ( const [file, scan] of Object.entries(SCANS) ) it(file, () => {
    expect(read(file)).toMatch(scan);
    expect(read(file)).not.toMatch(/cannotBeStruck|isAttackableObject/);
  });
});

describe("REA-117 — no reaction of an object, none to what happens to it", () => {
  const scene = (...tokens) => { const s = { id: "s", tokens, grid: { units: "ft" } }; for ( const t of tokens ) t.parent = s; return tokens; };
  beforeEach(() => { fired.length = 0; });
  it("its fall opens no « a creature drops nearby » window; opposite: a creature's does", () => {
    const [object, creature] = scene(trap({ mark: true }), guard(), token("other", { value: "humanoid" }));
    windowDropsNear(object);
    expect(fired).toEqual([]);
    windowDropsNear(creature);
    expect(fired[0].slice(0, 2)).toEqual(["dropsNear", ["other"]]);
  });
  it("nobody is asked before its saving throw or its damage", async () => {
    const [object] = scene(trap({ mark: true }), guard());
    Object.defineProperty(object.parent, "tokens", { get() { throw new Error("the scene was searched for reactors"); } });
    globalThis.fromUuid = async () => object;
    try {
      expect(await askSaveReactions(object, null)).toBeNull();
      expect(await askDamageGuardians("trap", null, null)).toBeNull();
    } finally { delete globalThis.fromUuid; }
  });
  it("held on their source: guardians of a hit, sight of a drop, Bloodied, Opportunity Attacks both ways, a spell cast, its own reactions, « brought down »", () => {
    const reactions = read("runtime/engine/reactions.mjs");
    expect(reactions).toMatch(/function guardiansOf\([^]{0,220}isUnpilotedObject\(hitToken\) \) return \[\];/);
    expect(reactions).toMatch(/function windowSeesDrop\([^]{0,90}isUnpilotedObject\(droppedToken\) \) return;/);
    expect(reactions).toContain("if ( pilotOf(token) || isUnpilotedObject(token) ) return [];");
    expect(reactions).toContain("if ( pilotOf(other) || isUnpilotedObject(other) ) continue;");
    expect(reactions).toMatch(/function reactionsOf\([^]{0,220}return isObjectToken\(\{ actor \}\) \? \[\] :/);
    expect(read("runtime/health/bloodied-windows.mjs")).toContain("isUnpilotedObject(token) ) return;");
    expect(read("runtime/characters/felled.mjs")).toContain("isUnpilotedObject(victim) ) continue;");
    expect(read("runtime/engine/gates.mjs")).toMatch(/function counterCandidates\([^]{0,260}isObjectToken\(token\)/);
  });
});

describe("VIS-183 — an object watches nobody", () => {
  it("the detection of the BG3 rules, the cover check of a Stealth Attack", () => {
    expect(read("runtime/vision/stealth.mjs")).toContain("!able(obs) || isObjectToken(obs) ||");
    expect(read("runtime/vision/hide.mjs")).toMatch(/exposed = token\.parent\.tokens\.filter\([^;]*!isObjectToken\(t\)/);
  });
});
