/**
 * Rolls spec (prive/specs/ROLLS.md) ROL-55, ROL-161, ROL-165, ROL-166: where success at a cost comes, and the order of the offers after
 * a saving throw the engine requested.
 *  - runtime/rolls/success-at-cost.mjs `holdForAtCost` (the GM's pause) and `nativeCandidate` (a dnd5e request card's roll), with the
 *    engine's shared helpers, its world settings and dnd5e's roll class mocked;
 *  - the source of runtime/engine/engine-messages.mjs `onSaveMessage`, read as text: the order of the offers is the order of the calls,
 *    each awaited before the next (the same reading the earlier spec guards use, tests/turn-spec-guards.test.mjs).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const settings = { successAtCost: true, successAtCostHold: 5 };
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  esc: s => s, isExecutor: () => true, loc: k => k, locEsc: k => k, log: () => {}, notice: () => {}, say: async () => {},
  tokenOfActor: () => null, viaActiveGM: async () => true
}));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: () => {} }));
vi.mock("../module/scripts/adapter/rolls/success-at-cost.mjs", () => ({ AT_COST_QUERY: "q", askCost: async () => null,
  askPlayerAtCost: async () => null, handleAtCostQuery: async () => null }));
vi.mock("../module/scripts/adapter/table/awaiting.mjs", () => ({ whileAwaiting: (a, fn) => fn() }));

class D20Roll { constructor(total, target) { this.total = total; this.options = { target }; } }
globalThis.CONFIG = { Dice: { D20Roll } };
globalThis.game = { settings: { get: (scope, key) => settings[key] } };
globalThis.Hooks = { callAll: () => {} };
globalThis.foundry = { utils: { randomID: () => "candidate000001" } };
Number.isNumeric ??= n => Number.isFinite(Number(n));

const { holdForAtCost, nativeCandidate, atCostCandidates, dismissAtCost } = await import("../module/scripts/runtime/rolls/success-at-cost.mjs");

const hero = { uuid: "Actor.hero", name: "Hero", type: "character" };

beforeEach(() => { settings.successAtCost = true; settings.successAtCostHold = 5; });

describe("ROL-161 — a save the engine applies is held for successAtCostHold seconds; at 0 the failure closes at once", () => {
  it("missed by 1, hold 5: a pause opens for the GM (a marker), the save waits for it", async () => {
    let settled = false;
    const held = holdForAtCost({ actor: hero, what: "save", total: 12, needed: 13, kind: "save" }).then(r => { settled = true; return r; });
    await new Promise(resolve => setTimeout(resolve, 20));
    const open = atCostCandidates();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: "save", by: 1, seconds: 5 });
    expect(settled).toBe(false);
    dismissAtCost(open[0].id);
    expect(await held).toBe(null);
  });

  it("opposite: hold 0 — no pause, the failure closes at once", async () => {
    settings.successAtCostHold = 0;
    expect(await holdForAtCost({ actor: hero, what: "save", total: 12, needed: 13, kind: "save" })).toBe(null);
    expect(atCostCandidates()).toHaveLength(0);
  });
});

describe("ROL-165 — not on the engine's own checks (escapes, contests), death saves or Concentration saves", () => {
  /** A roll message of a dnd5e request card: its type (`system.type`), the engine's flags if any. */
  const message = ({ type="save", engineFlags={}, request=true, total=12, dc=13 }={}) => ({
    type: "base", system: { type }, rolls: [new D20Roll(total, dc)], flags: { "dnd5e-combat": engineFlags },
    getFlag: (scope, key) => (scope === "dnd5e") && (key === "requestResult") ? (request ? { requestId: "r" } : null)
      : (scope === "dnd5e-combat" ? engineFlags[key] : undefined),
    getAssociatedActor: () => hero
  });

  it("a save rolled from a dnd5e request card with a DC, missed by 1: a candidate", () => {
    expect(nativeCandidate(message())).toMatchObject({ by: 1, needed: 13 });
  });

  it("opposite: a death save, a Concentration save, a roll the engine made itself (escape, contest flags), a roll of no request card", () => {
    expect(nativeCandidate(message({ type: "death" }))).toBe(null);
    expect(nativeCandidate(message({ type: "concentration" }))).toBe(null);
    expect(nativeCandidate(message({ engineFlags: { contest: { outcome: "lose" } } }))).toBe(null);
    expect(nativeCandidate(message({ engineFlags: { escape: true } }))).toBe(null);
    expect(nativeCandidate(message({ request: false }))).toBe(null);
  });

  it("the pause before an applied result is opened only by an attack resolution and a requested save", () => {
    const root = join(import.meta.dirname, "..", "module", "scripts");
    const files = [];
    const walk = dir => { for ( const f of readdirSync(dir) ) { const p = join(dir, f); if ( statSync(p).isDirectory() ) walk(p); else if ( f.endsWith(".mjs") ) files.push(p); } };
    walk(root);
    const callers = files.filter(f => /holdForAtCost\(/.test(readFileSync(f, "utf8"))).map(f => relative(root, f).replaceAll("\\", "/")).sort();
    expect(callers).toEqual(["runtime/engine/engine-commands.mjs", "runtime/engine/engine-messages.mjs", "runtime/rolls/success-at-cost.mjs"]);
  });
});

describe("ROL-55, ROL-166 — after a requested save: the offers in their order, success at a cost last", () => {
  const source = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "engine", "engine-messages.mjs"), "utf8");
  const body = source.slice(source.indexOf("export async function onSaveMessage"), source.indexOf("async function declaredSaveReflect"));
  const at = call => body.indexOf(call);

  it("the verdict waits for the 3D dice before the first offer", () => {
    expect(at("await waitForDice(message)")).toBeGreaterThan(0);
    expect(at("await waitForDice(message)")).toBeLessThan(at("offerHeroicD20("));
  });

  it("Heroic Inspiration, lowering, Legendary Resistance, an item's resistance, Bardic Inspiration, own features, others' features, success at a cost", () => {
    const calls = ["offerHeroicD20(", "offerSaveLowering(", "legendaryResistance(", "declaredSaveResist(", "offerInspiration(",
      "offerRollBonus(", "offerOthersRollBonus(", "holdForAtCost("];
    const places = calls.map(at);
    expect(places.every(p => p > 0), calls.filter((c, i) => places[i] <= 0).join(", ")).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  it("every offer is awaited before the next, and the verdict is sent after all of them", () => {
    for ( const call of ["offerHeroicD20(", "offerSaveLowering(", "legendaryResistance(", "declaredSaveResist(", "offerInspiration(",
      "offerRollBonus(", "offerOthersRollBonus(", "holdForAtCost("] ) {
      expect(body.slice(Math.max(0, at(call) - 12), at(call)), call).toMatch(/await\s+$/);
    }
    expect(at("dispatcher.send(")).toBeGreaterThan(at("holdForAtCost("));
  });
});
