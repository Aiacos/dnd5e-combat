/**
 * Issue #476: the effect a « creatures of your choice » area carries (dnd5e's « apply active effect » region behavior: Spirit Guardians'
 * halved Speed) spares whom its save spares — the caster and its side — instead of going to everybody inside.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { carriedFollowsSave, carriedEffectTakes } from "../module/scripts/core/areas/area.mjs";
import { normalizeFactions, useFactionTable } from "../module/scripts/core/table/factions.mjs";

const HOSTILE = -1, NEUTRAL = 0, FRIENDLY = 1;

describe("carriedFollowsSave — which carried effects follow the save's judgement", () => {
  it("a « creatures of your choice » area that spares the caster's side and asks for a save", () => {
    expect(carriedFollowsSave({ choice: true, affects: "enemy", saves: true })).toBe(true);
  });
  it("not an area with no choice (Silence, Storm of Radiance), an ally aura, nor an area without a save", () => {
    expect(carriedFollowsSave({ choice: false, affects: "", saves: true })).toBe(false);
    expect(carriedFollowsSave({ choice: false, affects: "enemy", saves: true })).toBe(false);
    expect(carriedFollowsSave({ choice: true, affects: "ally", saves: true })).toBe(false);
    expect(carriedFollowsSave({ choice: true, affects: "enemy", saves: false })).toBe(false);
  });
});

describe("carriedEffectTakes — the save's judgement, creature by creature", () => {
  afterEach(() => useFactionTable(null));
  const at = (token, disposition, extra={}) => ({ token, disposition, ...extra });
  const area = (disposition, side={}) => ({ origin: "caster", originDisposition: disposition, originSide: { disposition, uuid: "caster", ...side }, affects: "enemy" });

  it("never the caster, not its side, the others yes — a neutral creature included, as for the save", () => {
    expect(carriedEffectTakes(at("caster", FRIENDLY), area(FRIENDLY))).toBe(false);
    expect(carriedEffectTakes(at("ally", FRIENDLY), area(FRIENDLY))).toBe(false);
    expect(carriedEffectTakes(at("foe", HOSTILE), area(FRIENDLY))).toBe(true);
    expect(carriedEffectTakes(at("neutral", NEUTRAL), area(FRIENDLY))).toBe(true);
  });
  it("a hostile caster spares its own side", () => {
    expect(carriedEffectTakes(at("minion", HOSTILE), area(HOSTILE))).toBe(false);
    expect(carriedEffectTakes(at("hero", FRIENDLY), area(HOSTILE))).toBe(true);
  });
  it("factions first, dispositions otherwise", () => {
    useFactionTable({ ...normalizeFactions({ factions: [{ id: "red" }, { id: "blue" }, { id: "green" }],
      relations: { "blue|red": "hostile", "green|red": "allied" } }), grudges: [] });
    const red = area(HOSTILE, { faction: "red" });
    expect(carriedEffectTakes(at("rival", HOSTILE, { faction: "blue" }), red)).toBe(true);
    expect(carriedEffectTakes(at("friend", FRIENDLY, { faction: "green" }), red)).toBe(false);
  });
  it("the caster's own pick wins, for those it was asked about only", () => {
    const state = { picked: ["ally"], spared: ["foe"] };
    expect(carriedEffectTakes(at("ally", FRIENDLY), area(FRIENDLY), state)).toBe(true);
    expect(carriedEffectTakes(at("foe", HOSTILE), area(FRIENDLY), state)).toBe(false);
    expect(carriedEffectTakes(at("late foe", HOSTILE), area(FRIENDLY), state)).toBe(true);
  });
});

describe("refusesCarried — an effect about to be created by dnd5e's region behavior", () => {
  const docs = new Map();
  let refusesCarried, syncZoneEffects;
  let tokens;
  let region;

  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, settings: { register() {}, get: () => undefined },
      i18n: { localize: k => k, format: k => k, lang: "en" }, messages: { get: () => null } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.CONFIG ??= { DND5E: { movementUnits: { ft: { conversion: 1 } } }, specialStatusEffects: {}, queries: {} };
    globalThis.CONFIG.specialStatusEffects.CONCENTRATING ??= "concentrating";
    globalThis.canvas = null;
    globalThis.fromUuidSync = uuid => docs.get(uuid) ?? null;
    await import("../module/scripts/adapter/monsters/running-water.mjs");   // same load order as held-areas.test.mjs
    ({ refusesCarried, syncZoneEffects } = await import("../module/scripts/adapter/areas/zone-effects.mjs"));
  });

  const token = (name, disposition, { linked=false, actor=null }={}) => {
    const t = { uuid: `Scene.s.Token.${name}`, name, disposition, actorLink: linked, getFlag: () => undefined };
    t.actor = actor ?? { id: name, uuid: `Actor.${name}`, documentName: "Actor", type: "npc", system: {}, getFlag: () => undefined, token: linked ? null : t };
    t.actorId = t.actor.id;
    docs.set(t.uuid, t);
    tokens.push(t);
    return t;
  };
  /** The area of a synthetic spell around `caster`: a utility activity that lays it, and its save. */
  const lay = (caster, { affects={ type: "creature", choice: true }, types=["utility", "save"], flags={}, behavior="dnd5e.applyActiveEffect" }={}) => {
    const item = { name: "Ring", type: "spell", flags: {}, system: { identifier: "synthetic-ring", activities: types.map(type => ({ type })) } };
    docs.set("lays", { uuid: "lays", type: "utility", item, target: { affects } });
    region = { flags: { dnd5e: { activity: "lays", origin: caster.uuid }, "dnd5e-combat": flags }, tokens: new Set(tokens), parent: { tokens },
      getFlag: (scope, key) => region.flags[scope]?.[key] };
    docs.set("Scene.s.Region.r.RegionBehavior.b", { uuid: "Scene.s.Region.r.RegionBehavior.b", type: behavior, parent: region });
  };
  const carried = t => ({ parent: t.actor, system: { origin: { activity: "lays", behavior: "Scene.s.Region.r.RegionBehavior.b" } } });
  let caster, ally, foe;
  beforeEach(() => {
    docs.clear();
    tokens = [];
    [caster, ally, foe] = [token("caster", FRIENDLY), token("ally", FRIENDLY), token("foe", HOSTILE)];
  });

  it("the caster and its ally are refused the effect, the enemy gets it", () => {
    lay(caster);
    expect([caster, ally, foe].map(t => refusesCarried(carried(t)))).toEqual([true, true, false]);
  });
  it("an effect whose origin is the behavior itself is judged too", () => {
    lay(caster);
    expect(refusesCarried({ parent: ally.actor, origin: "Scene.s.Region.r.RegionBehavior.b", system: {} })).toBe(true);
  });
  it("the side noted at the cast holds, and the creatures spared then", () => {
    lay(caster, { flags: { area: { usage: "m", source: caster.uuid, originDisposition: HOSTILE, originSide: { disposition: HOSTILE }, affects: "enemy" } } });
    expect([ally, foe].map(t => refusesCarried(carried(t)))).toEqual([false, true]);
    lay(caster, { flags: { area: { usage: "m", source: caster.uuid, originDisposition: FRIENDLY, picked: [ally.uuid], spared: [foe.uuid] } } });
    expect([ally, foe].map(t => refusesCarried(carried(t)))).toEqual([false, true]);
  });
  it("dnd5e's own stands: cast without DAS, no choice, no save, another behavior, another effect", () => {
    lay(caster, { flags: { vanilla: true } });
    expect(refusesCarried(carried(ally))).toBe(false);
    for ( const options of [{ affects: { type: "creature", choice: false } }, { affects: { type: "ally", choice: true } }, { types: ["utility"] }, { behavior: "applyActiveEffect" }] ) {
      lay(caster, options);
      expect(refusesCarried(carried(ally)), JSON.stringify(options)).toBe(false);
    }
    lay(caster);
    expect(refusesCarried({ parent: ally.actor, origin: "Actor.caster.Item.x", system: {} })).toBe(false);
  });
  it("a creature that changed side inside: the effect is taken back, or laid, only when asked for the sides", async () => {
    const kept = { CONST: globalThis.CONST, fromUuid: globalThis.fromUuid };
    globalThis.CONST = { TOKEN_DISPOSITIONS: { SECRET: -2 } };
    const halved = { uuid: "halved", name: "Halved", toObject: () => ({ _id: "x", name: "Halved", system: { origin: {} } }) };
    globalThis.fromUuid = async uuid => (uuid === "halved" ? halved : docs.get(uuid) ?? null);
    try {
      lay(caster);
      const behavior = docs.get("Scene.s.Region.r.RegionBehavior.b");
      behavior.system = { effects: ["halved"] };
      region.behaviors = [behavior];
      region.shapes = [];
      const written = [];
      for ( const t of [ally, foe] ) {
        t.parent = { regions: [region] };
        t._source = { x: 0, y: 0, elevation: 0 };
        t.testInsideRegion = () => true;
        t.actor.effects = [];
        t.actor.deleteEmbeddedDocuments = async (type, ids) => written.push(`${t.name} -${ids.length}`);
        t.actor.createEmbeddedDocuments = async (type, list) => written.push(`${t.name} +${list.length} ${list[0].system.origin.behavior}`);
      }
      ally.actor.effects = [{ id: "e", name: "Halved", system: { origin: { behavior: behavior.uuid } } }];   // an enemy when it came in
      expect(await syncZoneEffects(ally)).toBe(0);
      expect(await syncZoneEffects(ally, { sides: true })).toBe(1);
      expect(await syncZoneEffects(foe, { sides: true })).toBe(1);
      expect(written).toEqual(["ally -1", `foe +1 ${behavior.uuid}`]);
      // Another token of the same actor, outside: its change of side leaves the area's effect alone.
      region.tokens.delete(ally);
      expect(await syncZoneEffects(ally, { sides: true })).toBe(0);
      region.tokens.add(ally);
      region.flags["dnd5e-combat"].vanilla = true;
      expect(await syncZoneEffects(ally, { sides: true })).toBe(0);
    } finally { Object.assign(globalThis, kept); }
  });
  it("an actor with two linked tokens is judged on the one inside", () => {
    const outside = token("twin", FRIENDLY, { linked: true });
    const inside = token("twin 2", HOSTILE, { linked: true, actor: outside.actor });
    lay(caster);
    region.tokens.delete(outside);
    expect(refusesCarried(carried(inside))).toBe(false);
    region.tokens.delete(inside);
    region.tokens.add(outside);
    expect(refusesCarried(carried(outside))).toBe(true);
  });
});
