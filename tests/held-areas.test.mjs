/**
 * Areas held by a caster mark (Tiny Hut, Discord 2026-12-06, Buck): a spell without concentration, cast on oneself, whose area stays on
 * the scene while a mark on the caster holds it. Removing the mark used to leave the area behind.
 */
import { describe, it, expect, beforeAll, beforeEach } from "vitest";

const MODULE = "dnd5e-combat";
const docs = new Map();
let scenes = [];
let held;

/** A region placed by `item`, with flags. */
function region(id, item, flags={}) {
  const r = { id, name: id, documentName: "Region", flags: { dnd5e: { item: item.uuid }, [MODULE]: { ...flags } },
    getFlag: (scope, key) => r.flags[scope]?.[key],
    async setFlag(scope, key, value) { r.flags[scope] ??= {}; r.flags[scope][key] = value; },
    async delete() { r.parent.regions.delete(r.id); } };
  return r;
}
function scene(...regions) {
  const map = new Map(regions.map(r => [r.id, r]));
  const s = { id: `S${scenes.length}`, regions: Object.assign(map, { filter: fn => [...map.values()].filter(fn), [Symbol.iterator]: () => map.values() }) };
  for ( const r of regions ) r.parent = s;
  scenes.push(s);
  return s;
}
function actor(name) {
  const a = { id: name, uuid: `Actor.${name}`, name, documentName: "Actor", items: [], effects: null };
  a.effects = Object.assign(new Map(), { some(fn) { return [...this.values()].some(fn); }, [Symbol.iterator]() { return this.values(); } });
  docs.set(a.uuid, a);
  return a;
}
function item(owner, id, { range="self", concentration=false }={}) {
  const i = { id, uuid: `${owner.uuid}.Item.${id}`, name: id, documentName: "Item", actor: owner, requiresConcentration: concentration,
    system: { range: { units: range }, properties: new Set(concentration ? ["concentration"] : []) } };
  docs.set(i.uuid, i);
  return i;
}
function mark(owner, id, origin, { statuses=[] }={}) {
  const e = { id, uuid: `${owner.uuid}.ActiveEffect.${id}`, name: id, parent: owner, origin: origin.uuid, statuses: new Set(statuses),
    system: {}, _source: {}, async delete() { owner.effects.delete(id); } };
  owner.effects.set(id, e);
  docs.set(e.uuid, e);
  return e;
}

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
    i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
  globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
  globalThis.CONFIG.specialStatusEffects.CONCENTRATING ??= "concentrating";
  globalThis.canvas = null;
  globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
  Object.defineProperty(globalThis.game, "scenes", { get: () => scenes, configurable: true });
  await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as concentration-bearer.test.mjs
  held = await import("../module/scripts/adapter/areas/held-areas.mjs");
});
beforeEach(() => { scenes = []; docs.clear(); });

describe("held areas: which effect is a caster mark", () => {
  it("an effect on the caster from its own self-range spell without concentration", () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    expect(held.heldMarkItem(mark(wizard, "m", hut))).toBe(hut);
  });
  it("not a concentration effect, nor a spell that needs concentration, nor a ranged one, nor on another creature", () => {
    const wizard = actor("Wizard");
    const ally = actor("Ally");
    const hut = item(wizard, "hut");
    expect(held.heldMarkItem(mark(wizard, "c", hut, { statuses: ["concentrating"] }))).toBe(null);
    expect(held.heldMarkItem(mark(wizard, "s", item(wizard, "shell", { concentration: true })))).toBe(null);
    expect(held.heldMarkItem(mark(wizard, "r", item(wizard, "grease", { range: "ft" })))).toBe(null);
    expect(held.heldMarkItem(mark(ally, "a", hut))).toBe(null);
  });
});

describe("held areas: the mark and its area end together", () => {
  it("the mark appears: the untied areas of its item are held by it (not another item's, not a concentration's)", async () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const other = item(wizard, "fog");
    const s = scene(region("R1", hut), region("R2", other), region("R3", hut, { concentration: "x" }));
    const m = mark(wizard, "m", hut);
    expect((await held.tieHeldRegions(m)).map(r => r.id)).toEqual(["R1"]);
    expect(s.regions.get("R1").getFlag(MODULE, held.HELD_BY_FLAG)).toBe(m.uuid);
    expect(s.regions.get("R2").getFlag(MODULE, held.HELD_BY_FLAG)).toBeUndefined();
  });
  it("the mark removed: its area goes (Buck's report), not the area of a newer casting", async () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const old = mark(wizard, "old", hut);
    const s = scene(region("R1", hut, { heldBy: old.uuid }), region("R2", hut));
    await old.delete();
    expect(await held.removeHeldRegions(old)).toBe(1);
    expect([...s.regions.keys()]).toEqual(["R2"]);
  });
  it("an area placed before the fix (no link): removed with the last mark of its item", async () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const m = mark(wizard, "m", hut);
    const s = scene(region("R1", hut));
    await m.delete();
    expect(await held.removeHeldRegions(m)).toBe(1);
    expect(s.regions.size).toBe(0);
  });
  it("the area deleted: the mark that held it ends, unless it holds another one", async () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const m = mark(wizard, "m", hut);
    const a = region("R1", hut, { heldBy: m.uuid });
    const b = region("R2", hut, { heldBy: m.uuid });
    const s = scene(a, b);
    s.regions.delete("R1");
    expect(await held.releaseHeldMark(a)).toBe(null);
    expect(wizard.effects.has("m")).toBe(true);
    s.regions.delete("R2");
    expect(await held.releaseHeldMark(b)).toBe(m);
    expect(wizard.effects.has("m")).toBe(false);
  });
  it("area and mark run out together (8 hours): the mark is left to its own expiry, no second delete", async () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const m = mark(wizard, "m", hut);
    m.start = { time: 0 };
    m.duration = { seconds: 8 * 3600 };
    const a = region("R1", hut, { heldBy: m.uuid });
    scene();
    expect(held.timeRanOut(m, 8 * 3600)).toBe(true);
    expect(held.timeRanOut(m, 3600)).toBe(false);
    expect(held.timeRanOut({ duration: { expired: true } }, 0)).toBe(true);
    globalThis.game.time = { worldTime: 8 * 3600 + 60 };
    expect(await held.releaseHeldMark(a)).toBe(null);
    expect(wizard.effects.has("m")).toBe(true);
    delete globalThis.game.time;
  });
  it("leavesArea: outside every held area of the token's scene; nothing held, nothing to leave", () => {
    const wizard = actor("Wizard");
    const hut = item(wizard, "hut");
    const m = mark(wizard, "m", hut);
    const s = scene(region("R1", hut, { heldBy: m.uuid }));
    const token = { parent: s };
    expect(held.leftHeldAreas(m, token, () => false)).toBe(true);
    expect(held.leftHeldAreas(m, token, () => true)).toBe(false);
    expect(held.leftHeldAreas(m, { parent: scene() }, () => false)).toBe(false);
  });
});
