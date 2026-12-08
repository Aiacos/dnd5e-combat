/**
 * The world's "without DAS" list on living items: an item read under a listed identifier has no content at all — the single point
 * where its passive rules are cut (adapter/content/content.mjs `contentOf`, `declaresKey`, `entryOfIdentifier`, the enchantment layer) —
 * and comes back whole when the identifier is taken off the list. Synthetic items and tables only.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { CONTENT_VERSION } from "../module/scripts/core/content/content.mjs";
import { registerTable, unregisterTable } from "../module/scripts/content/index.mjs";

let contentOf, declaresKey, entryOfIdentifier, withoutDasOf, layersOf, forgetWorldOverrides, forgetWithoutDasList, verdictOf;
let listed = [];
let overrides = {};
const list = ids => { listed = ids; forgetWithoutDasList(); };

function itemOf(identifier, extra={}) {
  const actor = { type: "character", items: [] };
  return { id: `id-${identifier}`, name: identifier, type: "feat", flags: {}, effects: [], actor,
    uuid: `Actor.a.Item.${identifier}`, system: { identifier, activities: new Map(), description: { value: "" } }, ...extra };
}

const TABLE = {
  "test-ember-ward": { aura: { range: 10, units: "ft", affects: "allies", saveBonus: "2" } },
  "test-plain-strike": { gmAlert: [{ text: "y" }] }
};

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.game = { user: { isGM: true }, users: {}, modules: { get: () => null },
    i18n: { localize: k => k, format: k => k, lang: "en" },
    settings: { register() {}, get: (scope, key) => {
      if ( key === "contentOverrides" ) return { v: CONTENT_VERSION, entries: overrides };
      if ( key === "withoutDas" ) return listed;
      return undefined;
    } } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.fromUuidSync = () => null;
  globalThis.CONFIG = { DND5E: {}, specialStatusEffects: {}, queries: {} };
  ({ contentOf, declaresKey, entryOfIdentifier, withoutDasOf, layersOf, forgetWorldOverrides } = await import("../module/scripts/adapter/content/content.mjs"));
  ({ forgetWithoutDasList } = await import("../module/scripts/adapter/content/vanilla-list.mjs"));
  ({ verdictOf } = await import("../module/scripts/adapter/content/verdict.mjs"));
  registerTable("test-without-das", TABLE);
}, 60000);

afterAll(() => unregisterTable("test-without-das"));

beforeEach(() => { overrides = {}; forgetWorldOverrides(); list([]); });

describe("an item on the world's \"without DAS\" list", () => {
  it("has no content, whatever layer declared it; its neighbour keeps its own", () => {
    const ward = itemOf("test-ember-ward");
    const strike = itemOf("test-plain-strike");
    overrides = { "test-ember-ward": { gmAlert: [{ text: "x" }] } };
    forgetWorldOverrides();
    expect(Object.keys(contentOf(ward).entry)).toEqual(expect.arrayContaining(["aura", "gmAlert"]));
    list(["test-ember-ward"]);
    const cut = contentOf(ward);
    expect(cut).toMatchObject({ identifier: "test-ember-ward", entry: null, withoutDas: true });
    expect(Object.values(cut.layers).some(Boolean)).toBe(false);
    expect(declaresKey(ward, "aura")).toBe(false);
    expect(entryOfIdentifier("test-ember-ward")).toBe(null);
    expect(withoutDasOf(ward)).toBe(true);
    expect(withoutDasOf("test-ember-ward")).toBe(true);
    expect(contentOf(strike).entry?.gmAlert).toBeTruthy();
    expect(contentOf(strike).withoutDas).toBeUndefined();
    expect(withoutDasOf(strike)).toBe(false);
  });

  it("comes back whole when taken off the list", () => {
    const ward = itemOf("test-ember-ward");
    list(["test-ember-ward"]);
    expect(contentOf(ward).entry).toBe(null);
    list([]);
    expect(contentOf(ward).entry?.aura).toBeTruthy();
    expect(declaresKey(ward, "aura")).toBe(true);
    expect(entryOfIdentifier("test-ember-ward")?.aura).toBeTruthy();
  });

  it("the verdict still shows the layers, and says the item is listed", () => {
    const ward = itemOf("test-ember-ward");
    list(["test-ember-ward"]);
    expect(layersOf(ward).tables.some(t => t.entry?.aura)).toBe(true);
    const verdict = verdictOf(ward);
    expect(verdict.withoutDas).toBe(true);
    expect(verdict.status).toBe("rules");
    list([]);
    expect(verdictOf(ward).withoutDas).toBe(false);
  });

  it("a stored value of another shape lists nothing", () => {
    list({ "test-ember-ward": true });
    expect(contentOf(itemOf("test-ember-ward")).entry?.aura).toBeTruthy();
  });
});
