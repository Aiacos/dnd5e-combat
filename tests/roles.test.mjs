/**
 * §597: role fallbacks of the shipped rules (core/content/roles.mjs, adapter/content/content.mjs). The rule keeps citing the official ids; its
 * `roles` are read only when one of them is missing from the item, all or nothing.
 *
 * Two guarantees the user asked for (an automation that works today must not be put at risk):
 *  1. THE ID PATH NEVER REACHES THE SELECTOR RESOLVER: an item that carries the ids reads the entry as it is, the same object, and
 *     no selector is resolved — checked on the pure function with a resolver that throws, and on `contentOf` over the WHOLE shipped
 *     table with the resolution counter.
 *  2. A fallback that does not hold leaves the rule exactly as it reads today.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { applyRoles, validateRoles } from "../module/scripts/core/content/roles.mjs";
import { locateSelector } from "../module/scripts/core/content/selectors.mjs";
import { validateEntry, mergeEntries } from "../module/scripts/core/content/content.mjs";
import { CONTENT, SHIPPED, SHIPPED_ROLES, registerTable, unregisterTable } from "../module/scripts/content/index.mjs";
import { ROLES } from "../module/scripts/content/roles.mjs";
import { CONTENT_VERSION } from "../module/scripts/core/content/content.mjs";

const never = () => { throw new Error("the selector resolver was reached on the id path"); };

/** An invented item: a Wisdom save that applies a Restrained effect, a fire damage activity. No data from a book. */
const shape = (save="saveHomeCopy0001", effect="effHomeCopy00001", damage="dmgHomeCopy00001") => ({
  activities: [{ id: save, type: "save", tags: ["wis"], effects: [effect] }, { id: damage, type: "damage", tags: ["fire"], effects: [] }],
  effects: [{ id: effect, tags: ["restrained"] }]
});
const OFFICIAL = { save: "aaaaaaaaaaaaaaaa", effect: "bbbbbbbbbbbbbbbb", damage: "cccccccccccccccc" };
const entry = () => ({
  triggers: [{ on: "startOfTurn", via: "effect", fromEffect: OFFICIAL.effect, do: [{ type: "resave", activity: OFFICIAL.save }] }],
  usageLimits: { [OFFICIAL.damage]: { oncePerTurn: true } },
  dataFixes: [{ effect: OFFICIAL.effect, path: "duration.rounds", value: 10 }],
  roles: { [OFFICIAL.save]: "@save:wis", [OFFICIAL.effect]: "@save:wis/effect:restrained", [OFFICIAL.damage]: "@damage:fire" }
});

describe("applyRoles (pure)", () => {
  it("the id path: every id on the item → the same object, the resolver never called", () => {
    const e = entry();
    const { entry: out, roles } = applyRoles(e, () => true, never);
    expect(out).toBe(e);
    expect(roles.map(r => r.via)).toEqual(["id", "id", "id"]);
  });

  it("an entry without roles is returned as it is, whatever the item", () => {
    const e = { triggers: [] };
    expect(applyRoles(e, () => false, never).entry).toBe(e);
    expect(applyRoles(null, () => false, never).entry).toBeNull();
  });

  it("a copy with other ids: each missing id replaced by what its selector designates, as value and as key; dataFixes untouched", () => {
    const sh = shape();
    const ids = new Set(["saveHomeCopy0001", "effHomeCopy00001", "dmgHomeCopy00001"]);
    const { entry: out, roles } = applyRoles(entry(), id => ids.has(id), s => locateSelector(s, sh));
    expect(out.triggers[0].fromEffect).toBe("effHomeCopy00001");
    expect(out.triggers[0].do[0].activity).toBe("saveHomeCopy0001");
    expect(Object.keys(out.usageLimits)).toEqual(["dmgHomeCopy00001"]);
    expect(out.dataFixes).toEqual(entry().dataFixes);
    expect(out.roles).toEqual(entry().roles);
    expect(roles.every(r => r.via === "selector")).toBe(true);
  });

  it("all or nothing: one fallback that finds nothing → the entry as written, every missing id reported", () => {
    const sh = shape();
    sh.activities = sh.activities.filter(a => a.type !== "damage");
    const ids = new Set(["saveHomeCopy0001", "effHomeCopy00001"]);
    const e = entry();
    const { entry: out, roles } = applyRoles(e, id => ids.has(id), s => locateSelector(s, sh));
    expect(out).toBe(e);
    expect(roles.find(r => r.id === OFFICIAL.damage)).toMatchObject({ via: "none", reason: "none" });
    expect(roles.find(r => r.id === OFFICIAL.save)).toMatchObject({ via: "none", reason: "blocked" });
  });

  it("two activities where the official item had one: several → the entry as written", () => {
    const sh = shape();
    sh.activities.push({ id: "save2HomeCopy001", type: "save", tags: ["wis"], effects: [] });
    const e = entry();
    const { entry: out, roles } = applyRoles(e, () => false, s => locateSelector(s, sh));
    expect(out).toBe(e);
    expect(roles.find(r => r.id === OFFICIAL.save)).toMatchObject({ via: "none", reason: "several" });
  });

  it("a fallback that lands on an id the entry already cites, or that another fallback took, is refused (taken)", () => {
    const sh = { activities: [{ id: "oneActivity00001", type: "save", tags: ["cha", "force"], effects: [] }], effects: [] };
    const e = { triggers: [{ on: "isHit", do: [{ type: "use", activity: "dddddddddddddddd" }, { type: "use", activity: "eeeeeeeeeeeeeeee" }] }],
      roles: { dddddddddddddddd: "@any:force", eeeeeeeeeeeeeeee: "@save" } };
    const { entry: out, roles } = applyRoles(e, () => false, s => locateSelector(s, sh));
    expect(out).toBe(e);
    expect(roles.map(r => r.reason)).toEqual(["blocked", "taken"]);
    const partial = { triggers: [{ on: "isHit", do: [{ type: "use", activity: "dddddddddddddddd" }, { type: "use", activity: "oneActivity00001" }] }],
      roles: { dddddddddddddddd: "@save" } };
    expect(applyRoles(partial, id => id === "oneActivity00001", s => locateSelector(s, sh)).roles[0]).toMatchObject({ via: "none", reason: "taken" });
  });

  it("only the missing ids are read: the ones the item carries stay, their selectors are never resolved", () => {
    const sh = shape(OFFICIAL.save, "effHomeCopy00001");
    const asked = [];
    const ids = new Set([OFFICIAL.save, "effHomeCopy00001", OFFICIAL.damage]);
    const { entry: out } = applyRoles(entry(), id => ids.has(id), s => { asked.push(s); return locateSelector(s, sh); });
    expect(asked).toEqual(["@save:wis/effect:restrained"]);
    expect(out.triggers[0]).toMatchObject({ fromEffect: "effHomeCopy00001", do: [{ activity: OFFICIAL.save }] });
  });
});

describe("the roles key in the schema", () => {
  it("ids to rankless selectors; a rank, a malformed selector or a non-id key is refused", () => {
    expect(validateRoles({ aaaaaaaaaaaaaaaa: "@save:wis" })).toEqual([]);
    expect(validateRoles({ aaaaaaaaaaaaaaaa: "@save:wis/effect:prone" })).toEqual([]);
    expect(validateRoles({ aaaaaaaaaaaaaaaa: "@save:2" })).toHaveLength(1);
    expect(validateRoles({ aaaaaaaaaaaaaaaa: "@save/effect:2" })).toHaveLength(1);
    expect(validateRoles({ aaaaaaaaaaaaaaaa: "save" })).toHaveLength(1);
    expect(validateRoles({ "@save": "@save" })).toHaveLength(1);
    expect(validateRoles({})).toHaveLength(1);
    expect(validateEntry(entry())).toEqual([]);
  });

  it("a later table replaces the fallbacks whole (no copy at each read: contentOf merges every item's entry)", () => {
    expect(mergeEntries([{ roles: { aaaaaaaaaaaaaaaa: "@save" } }, { roles: { bbbbbbbbbbbbbbbb: "@effect" } }]).roles)
      .toEqual({ bbbbbbbbbbbbbbbb: "@effect" });
  });

  it("the shipped fallbacks stay beside the shipped table: its entries are the same objects as before (§597, measured)", () => {
    for ( const ident of Object.keys(ROLES) ) expect(SHIPPED[ident].roles, ident).toBeUndefined();
    expect(Object.keys(SHIPPED_ROLES)).toEqual(expect.arrayContaining(Object.keys(ROLES)));
  });

  it("shipped fallbacks: each id is cited by its rule (outside dataFixes), each selector without rank", () => {
    const cites = (value, id) => (typeof value === "string") ? value === id
      : Array.isArray(value) ? value.some(v => cites(v, id))
      : (value && (typeof value === "object")) ? Object.entries(value).some(([k, v]) => !["dataFixes", "roles"].includes(k) && ((k === id) || cites(v, id))) : false;
    const wrong = [];
    for ( const [ident, roles] of Object.entries(ROLES) ) {
      if ( !SHIPPED[ident] ) { wrong.push(`${ident}: no shipped rule`); continue; }
      for ( const id of Object.keys(roles) ) if ( !cites(SHIPPED[ident], id) ) wrong.push(`${ident}.${id}: not cited`);
      wrong.push(...validateRoles(roles, `${ident}.`));
    }
    expect(wrong).toEqual([]);
    expect(Object.keys(ROLES).length).toBeGreaterThan(90);
  });
});

describe("contentOf: the id path over the whole shipped table", () => {
  let contentOf, roleResolutionCount, layersOf;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game ??= { user: { isGM: true }, users: {}, modules: { get: () => null }, i18n: { localize: k => k, format: k => k, lang: "en" },
      settings: { register() {}, get: (scope, key) => (key === "contentOverrides") ? { v: CONTENT_VERSION, entries: {} } : undefined } };
    globalThis.foundry ??= { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync ??= () => null;
    globalThis.CONFIG ??= { DND5E: {}, specialStatusEffects: {}, queries: {} };
    ({ contentOf, roleResolutionCount, layersOf } = await import("../module/scripts/adapter/content/content.mjs"));
  }, 60000);

  const actor = { type: "character", items: [] };
  const itemOf = (identifier, activities=[], effects=[]) => ({ id: `id-${identifier}`, name: identifier, type: "spell", flags: {}, actor,
    uuid: `Actor.a.Item.${identifier}`, effects,
    system: { identifier, description: { value: "" }, activities: collection(activities) } });
  /** A Foundry collection: `has(id)`, iterated by value. */
  const collection = list => { const m = new Map(list.map(a => [a.id, a])); m[Symbol.iterator] = () => m.values(); return m; };

  it("an item that carries every cited id reads the shipped entry, and no selector is ever resolved", () => {
    const before = roleResolutionCount();
    const wrong = [];
    for ( const [ident, roles] of Object.entries(ROLES) ) {
      const item = itemOf(ident, Object.keys(roles).map(id => ({ id, type: "utility" })));
      const read = contentOf(item).entry;
      if ( JSON.stringify(read) !== JSON.stringify(mergeEntries([CONTENT[ident]])) ) wrong.push(ident);
    }
    expect(wrong).toEqual([]);
    expect(roleResolutionCount()).toBe(before);
  });

  it("the counter does count: an item that carries none of them goes through the fallback", () => {
    const before = roleResolutionCount();
    const [ident] = Object.keys(ROLES);
    contentOf(itemOf(ident));
    expect(roleResolutionCount()).toBeGreaterThan(before);
  });

  it("an invented copy with its own ids: the rule lands through the fallback, and the verdict says so", () => {
    registerTable("roles-test", { "invented-hold": entry() });
    try {
      const copy = itemOf("invented-hold",
        [{ id: "saveHomeCopy0001", type: "save", save: { ability: ["wis"] }, effects: [{ _id: "effHomeCopy00001" }] },
          { id: "dmgHomeCopy00001", type: "damage", damage: { parts: [{ types: ["fire"] }] }, effects: [] }],
        [{ id: "effHomeCopy00001", name: "Held", statuses: new Set(["restrained"]) }]);
      const read = contentOf(copy).entry;
      expect(read.triggers[0]).toMatchObject({ fromEffect: "effHomeCopy00001", do: [{ activity: "saveHomeCopy0001" }] });
      expect(Object.keys(read.usageLimits)).toEqual(["dmgHomeCopy00001"]);
      const lines = layersOf(copy).tables.flatMap(t => t.roles);
      expect(lines.map(l => [l.via, l.to])).toEqual([["selector", "saveHomeCopy0001"], ["selector", "effHomeCopy00001"], ["selector", "dmgHomeCopy00001"]]);
      const official = itemOf("invented-hold", [{ id: OFFICIAL.save, type: "save" }, { id: OFFICIAL.damage, type: "damage" }], [{ id: OFFICIAL.effect, name: "x" }]);
      expect(layersOf(official).tables.flatMap(t => t.roles).map(l => l.via)).toEqual(["id", "id", "id"]);
    }
    finally { unregisterTable("roles-test"); }
  });
});
