/**
 * The reader on a living item (adapter/content/reading.mjs): the untranslated text a translation module kept (Babele's
 * `originalPayload.description`) is read as English whatever the client's language, so a short original is not left out as French.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { CONTENT_VERSION } from "../module/scripts/core/content/content.mjs";

describe("readingOf: a translated item's kept original", () => {
  let readingOf, contentOf, setContentEnabled;
  beforeAll(async () => {
    globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
    globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null },
      i18n: { localize: k => k, format: k => k, lang: "fr" },
      settings: { register() {}, get: (scope, key) => ((key === "contentOverrides") ? { v: CONTENT_VERSION, entries: {} } : undefined) } };
    globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
    globalThis.fromUuidSync = () => null;
    globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {} };
    if ( !String.prototype.slugify ) {
      String.prototype.slugify = function() { return this.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); };
    }
    ({ readingOf } = await import("../module/scripts/adapter/content/reading.mjs"));
    ({ contentOf, setContentEnabled } = await import("../module/scripts/adapter/content/content.mjs"));
  }, 60000);

  const item = (original, description) => {
    const it = { id: "translatedItem01", name: "Baguette", type: "equipment", uuid: "Actor.a.Item.translatedItem01",
      flags: original === null ? {} : { babele: { translated: true, originalPayload: { description: original } } },
      effects: [], system: { identifier: "wand", activities: new Map(), description: { value: description } } };
    it.system.activities[Symbol.iterator] = function* () { yield* this.values(); };
    it.actor = { type: "npc", items: [it] };
    return it;
  };

  it("a short English original, on a French client: read as English, from the original", () => {
    const r = readingOf(item("An Arcane Focus is a wand.", "Un focaliseur arcanique est une baguette."), { language: "fr" });
    expect(r.source).toBe("original");
    expect(r.reading.language.language).toBe("en");
    expect(r.reading.language.rulesRead).toBe(true);
  });

  it("no original kept: the description, with the caller's hint", () => {
    const r = readingOf(item(null, "Un focaliseur."), { language: "fr" });
    expect(r.source).toBe("description");
    expect(r.reading.language.language).toBe("fr");
    expect(r.reading.language.rulesRead).toBe(false);
  });

  // §884, seen on the bench in French (2026-12-31): the Balor's sentence takes « itself or a willing demon… » from its activity, which a
  // translation module translates without keeping the English. Its rule is declared for its sheet, whatever the language.
  it("the Balor's Teleport: the same rule in English and in French; none below Full", () => {
    const text = "<p>The X teleports [[lookup @target.affects.special activity=dnoRMdFzhUUku26D]] of itself up to [[lookup @range.value activity=dnoRMdFzhUUku26D]] feet to an unoccupied space the X can see.</p>";
    const teleport = (name, special, creature="mmBalor000000000") => {
      const it = item(text, "<p>Traduit.</p>");
      Object.assign(it, { id: "mmTeleport000000", name, uuid: `Actor.${creature}${name}.Item.mmTeleport000000` });
      it.system.identifier = "teleport";
      Object.assign(it.actor, { id: "worldActor000001", _stats: { compendiumSource: `Compendium.dnd-monster-manual.actors.Actor.${creature}` } });
      it.system.activities.set("dnoRMdFzhUUku26D", { id: "dnoRMdFzhUUku26D", type: "utility", activation: { type: "bonus" }, effects: [],
        range: { value: "60", units: "ft", special: "" }, target: { affects: { type: "willing", count: "1", special } } });
      return contentOf(it).entry;
    };
    const rule = { activity: "dnoRMdFzhUUku26D", mover: { within: 10, units: "ft", subtype: "demon" } };
    for ( const entry of [teleport("Téléportation", "un démon consentant ou lui-même"), teleport("Teleport", "itself or a willing demon within 10 feet")] ) {
      expect(entry.teleport).toEqual(rule);
      expect(entry.magical).toBe(true);
    }
    expect(teleport("Autre", "un démon consentant ou lui-même", "someOtherActor01")?.teleport).toBeUndefined();
    // Below Full (Essentials and Assisted alike: one switch, runtime/engine/levels.mjs `registerLevel`), no rule: dnd5e's card and cost.
    setContentEnabled(false);
    try { expect(teleport("Teleport", "itself or a willing demon within 10 feet")).toBeNull(); }
    finally { setContentEnabled(true); }
  });
});
