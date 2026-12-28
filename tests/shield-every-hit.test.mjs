/**
 * Core#452 — Shield offered on every hit: the verdict its button gives (runtime/engine/reaction-verdict.mjs) is the one the engine gives once
 * the reaction is taken, and so does the condition `hit.stoppableBy` of the reactions offered only when they stop the hit.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { missesAc, raisedAc } from "../module/scripts/core/attack/attack.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const roll = (total, natural, isCritical=false) => ({ total, natural, isCritical, isFumble: false });
const attributes = { ac: { value: 10, override: null } };
const actor = { id: "A1", statuses: new Set(), items: [], effects: [], system: { attributes } };
let factsFor, withAcVerdict;

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.fromUuidSync = uuid => ((uuid === "T1") ? { actor } : null);
  globalThis.fromUuid = async uuid => globalThis.fromUuidSync(uuid);
  await import("../module/scripts/adapter/content/content.mjs");
  ({ factsFor } = await import("../module/scripts/adapter/engine/facts.mjs"));
  ({ withAcVerdict } = await import("../module/scripts/runtime/engine/reaction-verdict.mjs"));
});

describe("missesAc", () => {
  it("below the AC only; a natural 20 never misses, a Critical Hit on a 19 may", () => {
    expect(missesAc(roll(14, 11), 15)).toBe(true);
    expect(missesAc(roll(15, 12), 15)).toBe(false);
    expect(missesAc(roll(12, 20, true), 30)).toBe(false);
    expect(missesAc(roll(22, 19, true), 25)).toBe(true);
    expect(missesAc(roll(25, 19, true), 25)).toBe(false);
  });
});

describe("raisedAc", () => {
  it("the bonus is added, except to an overridden AC; under a minimum, only what outgrows it counts", () => {
    expect(raisedAc({ base: 10, shield: 2, bonus: 1, cover: 0, min: 0, override: null }, 13, 5)).toBe(18);
    expect(raisedAc({ base: 12, shield: 0, bonus: 0, cover: 0, min: 17, override: null }, 17, 5)).toBe(17);
    expect(raisedAc({ base: 14, shield: 0, bonus: 0, cover: 0, min: 17, override: null }, 17, 5)).toBe(19);
    expect(raisedAc({ override: 10 }, 10, 5)).toBe(10);
    expect(raisedAc(undefined, 10, 5)).toBe(15);
  });
});

describe("the verdict of the window", () => {
  const HALF = { bonus: 2, inAc: 0 };
  const options = [{ name: "Shield", acBonus: 5 }, { name: "Uncanny Dodge", acBonus: null }];
  const verdict = async (r, target={}, ac={ value: 10, override: null }) => {
    attributes.ac = ac;
    return withAcVerdict(options, { attack: { roll: r } }, { token: "T1", ...target }, actor);
  };
  it("on the options that raise the AC, the others untouched", async () => {
    const [shield, dodge] = await verdict(roll(14, 11));
    expect(shield.stops).toBe(true);
    expect(dodge).toBe(options[1]);
    expect((await verdict(roll(15, 12)))[0].stops).toBe(false);
  });
  it("the cover counts once, in the AC the hit is judged against", async () => {
    expect((await verdict(roll(16, 13), { ac: 12, cover: HALF }))[0].stops).toBe(true);
    expect((await verdict(roll(17, 14), { ac: 12, cover: HALF }))[0].stops).toBe(false);
  });
  it("an AC overridden on the sheet takes no bonus: the hit lands", async () => {
    expect((await verdict(roll(12, 9), {}, { value: 10, override: 10 }))[0].stops).toBe(false);
  });
});

describe("hit.stoppableBy (reactions offered only when their bonus stops the hit)", () => {
  const stoppable = (target, r, n) => factsFor({ target: actor, resolution: { attack: { roll: r }, targets: [{ token: "T1", hit: true, ...target }] } })["hit.stoppableBy"](n);
  it("calculated cover is already in the AC of the verdict, counted once", () => {
    const cover = { bonus: 2, inAc: 0 };
    expect(stoppable({ ac: 12, cover }, roll(17, 14), 5)).toBe(false);
    expect(stoppable({ ac: 12, cover }, roll(16, 13), 5)).toBe(true);
    expect(stoppable({ ac: null, cover }, roll(16, 13), 5)).toBe(true);    // no AC in the verdict: the sheet's (10) and the cover
    expect(stoppable({ ac: null, cover }, roll(17, 14), 5)).toBe(false);
  });
  it("a cover condition ignored by the attack, or set by hand on an overridden AC: counted once as well", () => {
    expect(stoppable({ ac: 10, cover: { bonus: 0, inAc: 2, manual: true } }, roll(14, 11), 5)).toBe(true);
    expect(stoppable({ ac: 12, cover: { bonus: 2, inAc: 0, manual: true } }, roll(17, 14), 5)).toBe(false);
  });
  it("a bonus that is not a number: not offered, as before", () => {
    expect(stoppable({ ac: 10 }, roll(14, 11), "@prof")).toBe(false);
  });
  it("a Critical Hit on a 19 can be stopped, not when the total reaches the AC and the bonus", () => {
    expect(stoppable({ ac: 20, critical: true }, roll(22, 19, true), 5)).toBe(true);
    expect(stoppable({ ac: 17, critical: true }, roll(22, 19, true), 5)).toBe(false);
  });
  it("a natural 20 is never stopped, even turned into a normal hit (Adamantine Armor)", () => {
    expect(stoppable({ ac: 20, critical: true }, roll(22, 20, true), 5)).toBe(false);
    expect(stoppable({ ac: 20, critical: false, uncritted: true }, roll(22, 20, true), 5)).toBe(false);
  });
  it("a Critical Hit that is not the die's: unchanged, not offered", () => {
    expect(stoppable({ ac: 10, critical: true, reason: "autoCritical" }, roll(12, 9), 5)).toBe(false);
  });
  it("no cover, a plain hit: as before; no roll in hand: not excluded", () => {
    expect(factsFor({ target: actor })["hit.stoppableBy"](5)).toBe(true);
    expect(stoppable({ ac: 10 }, roll(14, 11), 5)).toBe(true);
    expect(stoppable({ ac: 10 }, roll(15, 12), 5)).toBe(false);
  });
});

describe("already under Shield", () => {
  const enchantment = id => ({ id, type: "enchantment", disabled: false, system: {}, statuses: new Set(), _stats: {}, getFlag: () => undefined, flags: {} });
  const holder = id => ({ ...actor, appliedEffects: [], items: [{ type: "spell", name: "Shield", system: { identifier: "shield" }, flags: {}, getFlag: () => undefined, effects: [enchantment(id)] }] });
  it("not by dnd5e's enchantment on the copy a cast activity grants; another enchantment still counts", () => {
    expect(factsFor({ target: holder("dnd5espellchange") })["target.hasEffect"]("shield")).toBe(false);
    expect(factsFor({ target: holder("profile000000000") })["target.hasEffect"]("shield")).toBe(true);
  });
});

describe("the acBonus key", () => {
  it("a positive integer", () => {
    const entry = acBonus => ({ triggers: [{ on: "isHit", do: [{ type: "use", acBonus }] }] });
    expect(validateEntry(entry(5))).toEqual([]);
    for ( const bad of [0, "5", 1.5] ) expect(validateEntry(entry(bad)).length).toBeGreaterThan(0);
  });
});
