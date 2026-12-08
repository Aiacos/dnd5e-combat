/**
 * Role selectors (core/content/selectors.mjs, §580) and aliases (§579): a rule written once works on the same spell or feature
 * whatever tool brought it — recognized under another identifier (alias), its activities and effects cited by role instead of by
 * document id (selector). Synthetic content only.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { validateEntry, validateAliases, aliasConflicts, validateSources, CONTENT_VERSION, SELECTOR_HEADS, SELECTOR_TYPES, isSelector, parseSelector,
  hasSelectors, resolveEntry, resolveSelector, locateSelector, shapeSignature, selectorName } from "../module/scripts/core/content/content.mjs";
import { isId, isDocId } from "../module/scripts/core/content/shared.mjs";
import { verdictFrom } from "../module/scripts/core/content/verdict.mjs";
import { SHIPPED, CONTENT, ALIASES, registerTable, unregisterTable, registerAliases, registeredAliases, citesSelectors,
  identityStamp } from "../module/scripts/content/index.mjs";

// Two save activities (Constitution, Strength), one damage activity; two effects, each applied by one save.
const SHAPE = Object.freeze({
  activities: [
    { id: "importSave000001", type: "save", name: "Frost Wave", tags: ["con", "cold"], effects: ["importEffect0001"] },
    { id: "importDamage0001", type: "damage", name: "", tags: ["cold"] },
    { id: "importSave000002", type: "save", name: "On a Failed Save", tags: ["str"], effects: ["importEffect0002"] }
  ],
  effects: [{ id: "importEffect0001", name: "Chilled" }, { id: "importEffect0002", name: "Frozen Solid", tags: ["restrained"] }]
});

describe("role selectors: grammar", () => {
  it("a head (activity type, any, effect), then words (data or a name), then at most one rank, last; an /effect tail", () => {
    for ( const ok of ["@save", "@save:2", "@attack", "@any:3", "@effect", "@effect:1", "@effect:frozen-solid", "@utility:open-2", "@save:wis",
      "@save:wis:2", "@damage:fire", "@attack:ranged:spell", "@any:fire:2", "@effect:restrained", "@save/effect", "@save:wis/effect:prone",
      "@save:2/effect:1"] ) {
      expect(isSelector(ok), ok).toBe(true);
    }
    for ( const bad of ["@save:0", "@save:", "@spell", "@Save", "@save:Two", "@save:2:3", "@save:2:wis", "save", "@", "@effect:-x", "@save:01",
      " @save", "@prof", "@effect/effect", "@save/effect:0", "@save/effects", "@save/", "@save/effect:", "@scale.monk.die", "@abilities.str.mod",
      "@item.level", null, 3, undefined] ) expect(isSelector(bad), String(bad)).toBe(false);
    expect(SELECTOR_HEADS).toEqual([...SELECTOR_TYPES, "any", "effect"]);
  });

  it("parseSelector: words, then a rank (none by default), and the /effect tail", () => {
    expect(parseSelector("@save")).toEqual({ head: "save", words: [], rank: null, effect: null });
    expect(parseSelector("@save:2")).toEqual({ head: "save", words: [], rank: 2, effect: null });
    expect(parseSelector("@save:wis:2")).toEqual({ head: "save", words: ["wis"], rank: 2, effect: null });
    expect(parseSelector("@effect:frozen-solid")).toEqual({ head: "effect", words: ["frozen-solid"], rank: null, effect: null });
    expect(parseSelector("@save:wis/effect:prone")).toEqual({ head: "save", words: ["wis"], rank: null, effect: { words: ["prone"], rank: null } });
    expect(parseSelector("@save/effect")).toEqual({ head: "save", words: [], rank: null, effect: { words: [], rank: null } });
    expect(parseSelector("@nope")).toBeNull();
  });

  it("the schema's id test and the selectors' grammar agree, and a selector is never a document id", () => {
    for ( const head of SELECTOR_HEADS ) for ( const arg of ["", ":1", ":12", ":some-name", ":wis:2", ...(head === "effect" ? [] : ["/effect:prone"])] ) {
      expect(isId(`@${head}${arg}`), `@${head}${arg}`).toBe(true);
      expect(isDocId(`@${head}${arg}`)).toBe(false);
    }
    for ( const bad of ["@save:0", "@spell", "@save:", "@Save", "court"] ) expect(isId(bad), bad).toBe(false);
    expect(isId("abcdefghij012345")).toBe(true);
    expect(isSelector("abcdefghij012345")).toBe(false);
  });

  it("selectorName: kebab-case, accents dropped", () => {
    expect(selectorName("On a Failed Save")).toBe("on-a-failed-save");
    expect(selectorName("  Gelé — à vif ")).toBe("gele-a-vif");
    expect(selectorName(null)).toBe("");
  });
});

describe("role selectors: resolution on one item", () => {
  it("by data first: a save ability, a damage type, a status; then by name; by rank as a last resort", () => {
    expect(resolveSelector("@save:con", SHAPE)).toBe("importSave000001");
    expect(resolveSelector("@save:str", SHAPE)).toBe("importSave000002");
    expect(resolveSelector("@damage", SHAPE)).toBe("importDamage0001");
    expect(resolveSelector("@damage:cold", SHAPE)).toBe("importDamage0001");
    expect(resolveSelector("@effect:restrained", SHAPE)).toBe("importEffect0002");
    expect(resolveSelector("@save:on-a-failed-save", SHAPE)).toBe("importSave000002");
    expect(resolveSelector("@effect:frozen-solid", SHAPE)).toBe("importEffect0002");
    expect(resolveSelector("@save:1", SHAPE)).toBe("importSave000001");
    expect(resolveSelector("@save:2", SHAPE)).toBe("importSave000002");
    expect(resolveSelector("@any:2", SHAPE)).toBe("importDamage0001");
    expect(resolveSelector("@any:cold:2", SHAPE)).toBe("importDamage0001");   // the rank counts among what matches
    expect(resolveSelector("@effect:2", SHAPE)).toBe("importEffect0002");
  });

  it("the effect an activity applies: /effect, alone or with its own words", () => {
    expect(resolveSelector("@save:con/effect", SHAPE)).toBe("importEffect0001");
    expect(resolveSelector("@save:str/effect:restrained", SHAPE)).toBe("importEffect0002");
    expect(locateSelector("@save:con/effect:restrained", SHAPE)).toEqual({ id: null, reason: "none" });
    expect(locateSelector("@damage/effect", SHAPE)).toEqual({ id: null, reason: "none" });
    expect(locateSelector("@save/effect", SHAPE)).toEqual({ id: null, reason: "several" });   // which save? several
  });

  it("fail closed: several matches without a rank designate nothing, and say so", () => {
    expect(locateSelector("@save", SHAPE)).toEqual({ id: null, reason: "several" });
    expect(locateSelector("@any:cold", SHAPE)).toEqual({ id: null, reason: "several" });
    expect(locateSelector("@effect", SHAPE)).toEqual({ id: null, reason: "several" });
    expect(locateSelector("@save:wis", SHAPE)).toEqual({ id: null, reason: "none" });
    expect(locateSelector("@save:3", SHAPE)).toEqual({ id: null, reason: "none" });
    expect(locateSelector("@nope", SHAPE)).toEqual({ id: null, reason: "invalid" });
    // One save only: the bare head is enough.
    expect(resolveSelector("@save", { activities: [SHAPE.activities[0]], effects: [] })).toBe("importSave000001");
  });

  it("nothing found: null, never an exception — an item without the activity, no item at all", () => {
    expect(resolveSelector("@save:3", SHAPE)).toBeNull();
    expect(resolveSelector("@attack", SHAPE)).toBeNull();
    expect(resolveSelector("@effect:burning", SHAPE)).toBeNull();
    expect(resolveSelector("@save", { activities: [], effects: [] })).toBeNull();
    expect(resolveSelector("@save:con", { activities: [{ id: "noTagsSave000001", type: "save" }], effects: [] })).toBeNull();
    expect(resolveSelector("@save", null)).toBeNull();
    expect(resolveSelector("not-a-selector", SHAPE)).toBeNull();
  });

  it("hasSelectors: as a value, in a list, as an object key, at any depth", () => {
    expect(hasSelectors({ curesOn: "@save" })).toBe(true);
    expect(hasSelectors({ usageLimits: { "@attack": { oncePerTurn: true } } })).toBe(true);
    expect(hasSelectors({ triggers: [{ on: "turnEnd", do: [{ type: "replay", activity: "@save:2" }] }] })).toBe(true);
    expect(hasSelectors({ usageLimits: { importSave000001: { oncePerTurn: true } }, recast: true })).toBe(false);
    expect(hasSelectors(null)).toBe(false);
  });

  it("resolveEntry: values, list members and object keys become the item's ids; the entry given is left as written", () => {
    const entry = {
      curesOn: "@save:con",
      endsOnUse: ["@save:2", "@damage"],
      usageLimits: { "@save:con": { oncePerTurn: true } },
      choice: { effects: "one", pool: { "@save:2": ["@effect:1", "@effect:frozen-solid"] } },
      triggers: [{ on: "turnEnd", do: [{ type: "replay", activity: "@save:2" }] }],
      recast: true
    };
    const before = JSON.stringify(entry);
    const { entry: resolved, unresolved, resolved: met } = resolveEntry(entry, SHAPE);
    expect(unresolved).toEqual([]);
    expect(met).toEqual([
      { key: "curesOn", selector: "@save:con", id: "importSave000001" },
      { key: "endsOnUse", selector: "@save:2", id: "importSave000002" }, { key: "endsOnUse", selector: "@damage", id: "importDamage0001" },
      { key: "usageLimits", selector: "@save:con", id: "importSave000001" },
      { key: "choice", selector: "@save:2", id: "importSave000002" }, { key: "choice", selector: "@effect:1", id: "importEffect0001" },
      { key: "choice", selector: "@effect:frozen-solid", id: "importEffect0002" },
      { key: "triggers", selector: "@save:2", id: "importSave000002" }
    ]);
    expect(resolved).toEqual({
      curesOn: "importSave000001",
      endsOnUse: ["importSave000002", "importDamage0001"],
      usageLimits: { importSave000001: { oncePerTurn: true } },
      choice: { effects: "one", pool: { importSave000002: ["importEffect0001", "importEffect0002"] } },
      triggers: [{ on: "turnEnd", do: [{ type: "replay", activity: "importSave000002" }] }],
      recast: true
    });
    expect(JSON.stringify(entry)).toBe(before);
    expect(hasSelectors(resolved)).toBe(false);
    expect(validateEntry(resolved)).toEqual([]);
  });

  it("a selector that finds nothing drops the rule that cites it, whole, and is reported", () => {
    const { entry, unresolved } = resolveEntry({
      curesOn: "@attack",                                                        // a value: the key goes
      endsOnUse: ["@save:con", "@heal"],                                         // one member missing: the key goes, never half a list
      usageLimits: { "@save:con": { oncePerTurn: true }, "@attack:2": { oncePerTurn: true } },   // a map key: that pair only
      ranges: { "@heal": { value: 30, units: "ft" } },                           // its only pair: the key goes
      triggers: [
        { on: "turnEnd", do: [{ type: "replay", activity: "@save:con" }] },
        { on: "turnStart", do: [{ type: "resave" }, { type: "damage", to: "bearer", activity: "@damage:2" }] }   // the declaration goes, not one step
      ],
      recast: true
    }, SHAPE);
    expect(entry).toEqual({
      usageLimits: { importSave000001: { oncePerTurn: true } },
      triggers: [{ on: "turnEnd", do: [{ type: "replay", activity: "importSave000001" }] }],
      recast: true
    });
    expect(unresolved).toEqual([
      { key: "curesOn", selector: "@attack", reason: "none" }, { key: "endsOnUse", selector: "@heal", reason: "none" },
      { key: "usageLimits", selector: "@attack:2", reason: "none" }, { key: "ranges", selector: "@heal", reason: "none" },
      { key: "triggers", selector: "@damage:2", reason: "none" }
    ]);
  });

  it("an ambiguous selector drops its rule like a missing one, reported as `several`", () => {
    const { entry, unresolved } = resolveEntry({ curesOn: "@save", usageLimits: { "@effect": { oncePerTurn: true } }, recast: true }, SHAPE);
    expect(entry).toEqual({ recast: true });
    expect(unresolved).toEqual([{ key: "curesOn", selector: "@save", reason: "several" }, { key: "usageLimits", selector: "@effect", reason: "several" }]);
  });

  it("nothing left: a null entry; no item: every selector is unresolved", () => {
    expect(resolveEntry({ curesOn: "@save" }, { activities: [], effects: [] })).toEqual({ entry: null,
      unresolved: [{ key: "curesOn", selector: "@save", reason: "none" }], resolved: [] });
    expect(resolveEntry({ triggers: { on: "turnEnd", do: [{ type: "replay", activity: "@save" }] } }, null).entry).toBeNull();
    expect(resolveEntry(null, SHAPE)).toEqual({ entry: null, unresolved: [], resolved: [] });
  });

  it("in a map, a written id wins over a selector that resolves to it; of two selectors, the last written", () => {
    const { entry } = resolveEntry({ usageLimits: { "@save:con": { whenEmpty: "block" }, importSave000001: { oncePerTurn: true } } }, SHAPE);
    expect(entry.usageLimits).toEqual({ importSave000001: { oncePerTurn: true } });
    const twice = resolveEntry({ usageLimits: { "@save:con": { whenEmpty: "block" }, "@any:1": { oncePerTurn: true } } }, SHAPE).entry;
    expect(twice.usageLimits).toEqual({ importSave000001: { oncePerTurn: true } });
  });

  it("shapeSignature changes with an id, a type, a name or the order — what a kept resolution depends on", () => {
    const base = shapeSignature(SHAPE);
    const change = fn => { const s = JSON.parse(JSON.stringify(SHAPE)); fn(s); return shapeSignature(s); };
    expect(change(() => {})).toBe(base);
    expect(change(s => { s.activities[0].id = "otherSave0000001"; })).not.toBe(base);
    expect(change(s => { s.activities[1].type = "heal"; })).not.toBe(base);
    expect(change(s => { s.activities.reverse(); })).not.toBe(base);
    expect(change(s => { s.effects[0].name = "Cold"; })).not.toBe(base);
    expect(change(s => { s.effects.pop(); })).not.toBe(base);
    expect(change(s => { s.activities[0].tags = ["wis"]; })).not.toBe(base);
    expect(change(s => { s.activities[0].effects = []; })).not.toBe(base);
    expect(change(s => { s.effects[1].tags = ["prone"]; })).not.toBe(base);
  });
});

describe("role selectors: the schema accepts one exactly where it accepts an id", () => {
  it("as a value, in a list, as a key; a malformed one is refused like a wrong id", () => {
    expect(validateEntry({ curesOn: "@save" })).toEqual([]);
    expect(validateEntry({ endsOnUse: ["@save:2", "abcdefghij012345"] })).toEqual([]);
    expect(validateEntry({ usageLimits: { "@attack": { oncePerTurn: true } } })).toEqual([]);
    expect(validateEntry({ fadesOnLongRest: ["@effect:1"] })).toEqual([]);
    expect(validateEntry({ triggers: [{ on: "turnEnd", do: [{ type: "replay", activity: "@save" }] }] })).toEqual([]);
    expect(validateEntry({ curesOn: "@save:0" })).toHaveLength(1);
    expect(validateEntry({ curesOn: "@spell" })).toHaveLength(1);
    expect(validateEntry({ usageLimits: { "@attack:": { oncePerTurn: true } } })).toHaveLength(1);
    expect(validateEntry({ endsOnUse: ["@save", "save"] })).toHaveLength(1);
  });

  it("every key that lists activity or effect ids takes selectors: no id test written on the spot in the validators", () => {
    // Found on the bench: `noDamage`, `dropsEffects`, `burns` and `formLock.onAttempt` tested the 16 characters themselves.
    expect(validateEntry({ noDamage: ["@attack"] })).toEqual([]);
    expect(validateEntry({ dropsEffects: ["@effect:1"] })).toEqual([]);
    expect(validateEntry({ burns: ["@effect"] })).toEqual([]);
    const local = /\/\^\[A-Za-z0-9\]\{16\}\$\//;
    const dir = new URL("../module/scripts/core/content/", import.meta.url);
    // data-fixes.mjs is not an entry validator: it checks the `dataFixes` table, written by document ids. It sat beside this
    // folder until the domain sub-folders of 2026-12-08 and was never read by this test.
    const stray = readdirSync(dir).filter(f => f.endsWith(".mjs") && !["shared.mjs", "data-fixes.mjs"].includes(f))
      .filter(f => local.test(readFileSync(new URL(f, dir), "utf8")));
    expect(stray).toEqual([]);
  });

  it("a document id stays a document id: sources never take a selector", () => {
    expect(validateSources({ "@save": "frost-wave" })).toHaveLength(1);
    expect(validateSources({ tiersDocument001: "frost-wave" })).toEqual([]);
  });

  it("shipped content cites no selector: its ids are the official documents', and `contentOf` reads it straight", () => {
    expect(Object.keys(SHIPPED).filter(id => hasSelectors(SHIPPED[id]))).toEqual([]);
  });
});

describe("aliases: validation", () => {
  it("{ foreign identifier: engine identifier }, both in kebab-case", () => {
    expect(validateAliases({ "frost-wave-homebrew": "frost-wave", "wave-of-frost": "frost-wave" })).toEqual([]);
    expect(validateAliases([])).toEqual(["aliases: an object { foreign identifier: engine identifier } expected"]);
    expect(validateAliases({ "Frost Wave": "frost-wave" })).toEqual(["aliases.Frost Wave: kebab-case identifier expected as the key"]);
    expect(validateAliases({ "wave-of-frost": "Frost Wave", other: 3 })).toEqual([
      "aliases.wave-of-frost: kebab-case identifier expected", "aliases.other: kebab-case identifier expected"]);
  });

  it("refused: an alias of itself, a chain, an identifier the engine already has content for", () => {
    expect(validateAliases({ "frost-wave": "frost-wave" })).toEqual(["aliases.frost-wave: an identifier is not an alias of itself"]);
    expect(validateAliases({ a: "b", b: "c" })).toEqual(['aliases.a: "b" is itself an alias (an alias is followed once)']);
    const reserved = id => id === "official-spell";
    expect(validateAliases({ "official-spell": "my-version" }, { reserved })).toEqual([
      "aliases.official-spell: the engine already has content under this identifier"]);
    expect(validateAliases({ "my-copy": "official-spell" }, { reserved })).toEqual([]);
  });
});

describe("aliases: two tables, one foreign identifier", () => {
  it("another target is a conflict, named with the table that gives it; the same target is not", () => {
    const registered = { "pack:a": { "wave-of-frost": "frost-wave", "icy-wave": "frost-wave" }, "pack:b": { "wave-of-frost": "frost-burst" } };
    expect(aliasConflicts({ "wave-of-frost": "frost-wave", "icy-wave": "frost-nova", "new-one": "frost-wave" }, registered)).toEqual([
      { alias: "icy-wave", target: "frost-nova", source: "pack:a", other: "frost-wave" },
      { alias: "wave-of-frost", target: "frost-wave", source: "pack:b", other: "frost-burst" }
    ]);
    expect(aliasConflicts({}, registered)).toEqual([]);
    expect(aliasConflicts({ a: "b" }, null)).toEqual([]);
  });
});

describe("aliases and selectors: the tables", () => {
  afterEach(() => { for ( const source of ["test-a", "test-b"] ) { unregisterTable(source); registerAliases(source, {}); } });

  it("registered, listed, replaced, withdrawn with the table; the last table registered wins", () => {
    const stamp = identityStamp();
    registerAliases("test-a", { "wave-of-frost": "frost-wave" });
    registerAliases("test-b", { "wave-of-frost": "frost-burst", "icy-wave": "frost-wave" });
    expect(identityStamp()).toBeGreaterThan(stamp);
    expect(registeredAliases()).toEqual({ "test-a": { "wave-of-frost": "frost-wave" }, "test-b": { "wave-of-frost": "frost-burst", "icy-wave": "frost-wave" } });
    expect(ALIASES).toEqual({ "wave-of-frost": "frost-burst", "icy-wave": "frost-wave" });
    // Registered again, a table keeps its place in the order (like its entries): test-b still wins.
    registerAliases("test-a", { "wave-of-frost": "frost-nova" });
    expect(ALIASES["wave-of-frost"]).toBe("frost-burst");
    registerTable("test-b", {});
    unregisterTable("test-b");
    expect(ALIASES).toEqual({ "wave-of-frost": "frost-nova" });
    expect(registeredAliases()).toEqual({ "test-a": { "wave-of-frost": "frost-nova" } });
  });

  it("citesSelectors: only the identifiers a registered table cites a selector under", () => {
    registerTable("test-a", { "frost-wave": { curesOn: "@save" }, "frost-burst": { recast: true } });
    expect(citesSelectors("frost-wave")).toBe(true);
    expect(citesSelectors("frost-burst")).toBe(false);
    expect(citesSelectors("fireball")).toBe(false);
    unregisterTable("test-a");
    expect(citesSelectors("frost-wave")).toBe(false);
    expect("frost-wave" in CONTENT).toBe(false);
  });
});

describe("aliases and selectors: on a living item (adapter/content/content.mjs)", () => {
  let contentOf, identifierOf, layersOf, entryOfIdentifier, forgetWorldOverrides, verdictOf;
  let overrides = {};
  const writeOverrides = entries => { overrides = entries; forgetWorldOverrides(); };

  /** An item as an importer would bring it: its own identifier, its own activity and effect ids. */
  function imported({ identifier="wave-of-frost", name="Wave of Frost", flags={}, activities, effects }={}) {
    const acts = activities ?? [
      { id: "importSave000001", type: "save", sort: 0, _source: { name: "" } },
      { id: "importDamage0001", type: "damage", sort: 100000, _source: { name: "" } }
    ];
    const item = { id: "importedItem0001", name, type: "spell", flags, uuid: "Actor.a.Item.importedItem0001",
      effects: effects ?? [{ id: "importEffect0001", name: "Chilled", sort: 0 }],
      system: { identifier, activities: new Map(acts.map(a => [a.id, a])), description: { value: "" } } };
    item.system.activities[Symbol.iterator] = function* () { yield* this.values(); };
    item.actor = { type: "character", items: [item] };
    return item;
  }

  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null },
      i18n: { localize: k => k, format: k => k, lang: "en" },
      settings: { register() {}, get: (scope, key) => ((key === "contentOverrides") ? { v: CONTENT_VERSION, entries: overrides } : undefined) } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync = () => null;
    globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {} };
    if ( !String.prototype.slugify ) {
      // Foundry's own (common/primitives/string.mjs), as far as an identifier needs it.
      String.prototype.slugify = function() { return this.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); };
    }
    ({ contentOf, identifierOf, layersOf, entryOfIdentifier, forgetWorldOverrides } = await import("../module/scripts/adapter/content/content.mjs"));
    ({ verdictOf } = await import("../module/scripts/adapter/content/verdict.mjs"));
  }, 60000);

  beforeEach(() => writeOverrides({}));
  afterEach(() => { for ( const source of ["test-a", "test-b"] ) { unregisterTable(source); registerAliases(source, {}); } });

  it("an alias: the item is read under the engine's identifier, at once, and under its own again when withdrawn", () => {
    const item = imported();
    expect(identifierOf(item)).toEqual({ id: "wave-of-frost", from: "item" });
    registerAliases("test-a", { "wave-of-frost": "frost-wave" });
    // No waiting for the kept identifier to age (§527): registering aliases makes it stale.
    expect(identifierOf(item)).toEqual({ id: "frost-wave", from: "alias", alias: "wave-of-frost" });
    registerAliases("test-a", {});
    expect(identifierOf(item)).toEqual({ id: "wave-of-frost", from: "item" });
  });

  it("an alias applies to the identifier read from a name too: the name an importer kept, then the item's name", () => {
    registerAliases("test-a", { "wave-frost": "frost-wave", "vague-de-givre": "frost-wave" });
    // Created under a translated name: dnd5e wrote the identifier from it; the importer kept the original name.
    const translated = imported({ identifier: "vague-givree", name: "Vague givrée", flags: { ddbimporter: { originalName: "Wave, Frost" } } });
    expect(identifierOf(translated)).toEqual({ id: "frost-wave", from: "alias", alias: "wave-frost" });
    const named = imported({ identifier: "", name: "Vague de givre" });
    expect(identifierOf(named)).toEqual({ id: "frost-wave", from: "alias", alias: "vague-de-givre" });
    // An item that keeps its own identifier is not renamed by a kept original name.
    const kept = imported({ identifier: "glacial-surge", name: "Vague givrée", flags: { ddbimporter: { originalName: "Wave, Frost" } } });
    expect(identifierOf(kept)).toEqual({ id: "glacial-surge", from: "item" });
  });

  it("a rule written with selectors under the engine identifier plays on the imported item's own ids", () => {
    registerTable("test-a", { "frost-wave": { curesOn: "@save", usageLimits: { "@damage": { oncePerTurn: true } }, savedEffects: ["@effect"] } });
    registerAliases("test-a", { "wave-of-frost": "frost-wave" });
    const item = imported();
    const read = contentOf(item);
    expect(read.identifier).toBe("frost-wave");
    expect(read.entry).toEqual({ usageLimits: { importDamage0001: { oncePerTurn: true } }, curesOn: "importSave000001", savedEffects: ["importEffect0001"] });
    // The same rule on the official item, with other ids: same reading, its own ids.
    const official = imported({ identifier: "frost-wave", name: "Frost Wave",
      activities: [{ id: "officialSave0001", type: "save", sort: 0 }, { id: "officialDamage01", type: "damage", sort: 1 }],
      effects: [{ id: "officialEffect01", name: "Chilled", sort: 0 }] });
    expect(contentOf(official).entry).toEqual({ usageLimits: { officialDamage01: { oncePerTurn: true } }, curesOn: "officialSave0001", savedEffects: ["officialEffect01"] });
    // The table itself is untouched: selectors are resolved per item, never written back.
    expect(CONTENT["frost-wave"].curesOn).toBe("@save");
  });

  it("activities are ranked as the sheet shows them: by `sort`, then by the order of the data", () => {
    registerTable("test-a", { "wave-of-frost": { curesOn: "@save:1", endsOnUse: ["@save:2"] } });
    const item = imported({ activities: [
      { id: "importSaveLate01", type: "save", sort: 200000 }, { id: "importSaveFirst1", type: "save", sort: 100000 } ] });
    expect(contentOf(item).entry).toEqual({ curesOn: "importSaveFirst1", endsOnUse: ["importSaveLate01"] });
  });

  it("kept per item, and read again when its activities change or a table is registered", () => {
    registerTable("test-a", { "wave-of-frost": { curesOn: "@save:2" } });
    const item = imported();
    expect(contentOf(item).entry).toBeNull();                       // one save activity only
    expect(contentOf(item).layers.module).toBe(false);
    item.system.activities.set("importSave000002", { id: "importSave000002", type: "save", sort: 300000 });
    expect(contentOf(item).entry).toEqual({ curesOn: "importSave000002" });
    item.system.activities.delete("importSave000001");
    expect(contentOf(item).entry).toBeNull();
    registerTable("test-a", { "wave-of-frost": { curesOn: "@save" } });
    expect(contentOf(item).entry).toEqual({ curesOn: "importSave000002" });
  });

  it("each table is resolved before the merge: a later table's selector meets an earlier table's id as an id", () => {
    registerTable("test-a", { "wave-of-frost": { usageLimits: { importSave000001: { oncePerTurn: true, whenEmpty: "block" } } } });
    registerTable("test-b", { "wave-of-frost": { usageLimits: { "@save": { oncePerTurn: true } } } });
    // `usageLimits` merges field by field: the later table's pair replaces the earlier one under the same id.
    expect(contentOf(imported()).entry).toEqual({ usageLimits: { importSave000001: { oncePerTurn: true } } });
  });

  it("world override and item flags take selectors too", () => {
    writeOverrides({ "wave-of-frost": { curesOn: "@save" } });
    const item = imported({ flags: { "dnd5e-combat": { endsOnUse: ["@damage"], savedEffects: ["@effect:9"] } } });
    expect(contentOf(item).entry).toEqual({ curesOn: "importSave000001", endsOnUse: ["importDamage0001"] });
    const layers = layersOf(item);
    expect(layers.world).toEqual({ entry: { curesOn: "importSave000001" }, unresolved: [],
      resolved: [{ key: "curesOn", selector: "@save", id: "importSave000001" }] });
    expect(layers.item.unresolved).toEqual([{ key: "savedEffects", selector: "@effect:9", reason: "none" }]);
  });

  it("on a living item, data words read dnd5e's own fields: save ability, damage types, attack kind, statuses, applied effects", () => {
    registerTable("test-a", { "wave-of-frost": {
      curesOn: "@save:wis", endsOnUse: ["@attack:ranged", "@damage:thunder"], savedEffects: ["@save:wis/effect:restrained"] } });
    const item = imported({
      activities: [
        { id: "importSaveDex001", type: "save", sort: 0, save: { ability: new Set(["dex"]) }, damage: { parts: [{ types: new Set(["fire"]) }] } },
        { id: "importSaveWis001", type: "save", sort: 1, save: { ability: new Set(["wis"]) }, effects: [{ _id: "importEffectRst1" }] },
        { id: "importAttack0001", type: "attack", sort: 2, attack: { type: { value: "ranged", classification: "spell" } } },
        { id: "importAttack0002", type: "attack", sort: 3, attack: { type: { value: "melee", classification: "weapon" } } },
        { id: "importDamage0001", type: "damage", sort: 4, damage: { parts: [{ types: new Set(["thunder"]) }] } }
      ],
      effects: [{ id: "importEffectPrn1", name: "Knocked", sort: 0, statuses: new Set(["prone"]) },
        { id: "importEffectRst1", name: "Held", sort: 1, statuses: new Set(["restrained"]) }] });
    expect(contentOf(item).entry).toEqual({ curesOn: "importSaveWis001", endsOnUse: ["importAttack0001", "importDamage0001"],
      savedEffects: ["importEffectRst1"] });
  });

  it("without an item (`entryOfIdentifier`): what cites a selector is left out, the rest stays", () => {
    registerTable("test-a", { "wave-of-frost": { curesOn: "@save", recast: true } });
    expect(entryOfIdentifier("wave-of-frost")).toEqual({ recast: true });
  });

  it("the verdict shows the alias and what found nothing on the item", () => {
    registerTable("test-a", { "frost-wave": { curesOn: "@save", endsOnUse: ["@heal"], usageLimits: { "@attack": { oncePerTurn: true } } } });
    registerAliases("test-a", { "wave-of-frost": "frost-wave" });
    const v = verdictOf(imported());
    expect(v.identifier).toBe("frost-wave");
    expect(v.identifierFrom).toBe("alias");
    expect(v.alias).toBe("wave-of-frost");
    expect(v.status).toBe("rules");
    expect(v.keys).toEqual(["curesOn"]);
    expect(v.layers).toEqual([{ layer: "registered", source: "test-a", keys: ["curesOn"], redundant: [], unresolved: ["@heal", "@attack"] }]);
    expect(v.unresolved).toEqual([
      { layer: "registered", source: "test-a", key: "endsOnUse", selector: "@heal", reason: "none" },
      { layer: "registered", source: "test-a", key: "usageLimits", selector: "@attack", reason: "none" }
    ]);
    expect(v.selectors).toEqual([{ layer: "registered", source: "test-a", key: "curesOn", selector: "@save", id: "importSave000001" }]);
  });

  it("a layer whose every rule was dropped still shows in the verdict, with nothing read", () => {
    const v = verdictFrom({ identifier: { id: "frost-wave", from: "item" }, activities: ["save"],
      layers: [{ layer: "registered", source: "pack:x", entry: null, unresolved: [{ key: "curesOn", selector: "@attack" }] }] });
    expect(v.status).toBe("data");
    expect(v.alias).toBeNull();
    expect(v.layers).toEqual([{ layer: "registered", source: "pack:x", keys: [], redundant: [], unresolved: ["@attack"] }]);
  });

  it("an identifier no table cites a selector under is read straight from the table: same object, no copy", () => {
    registerTable("test-a", { "wave-of-frost": { recast: true }, "other-spell": { curesOn: "@save" } });
    const item = imported();
    const started = performance.now();
    for ( let i = 0; i < 20000; i++ ) contentOf(item);
    const plain = performance.now() - started;
    unregisterTable("test-a");
    registerTable("test-a", { "wave-of-frost": { recast: true } });
    const again = performance.now();
    for ( let i = 0; i < 20000; i++ ) contentOf(item);
    const without = performance.now() - again;
    // A table that cites selectors elsewhere costs this item nothing measurable (one Set lookup): generous bound, slow machines included.
    expect(plain).toBeLessThan((without * 3) + 50);
  });
});
