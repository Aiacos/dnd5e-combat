import { describe, it, expect } from "vitest";
import { verdictFrom, VERDICT_STATUSES, VERDICT_LAYERS, DATA_ONLY_KEYS } from "../module/scripts/core/content/verdict.mjs";
import { ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";

/**
 * The verdict on an item (core/content/verdict.mjs): what the engine reads for it, by layer. Synthetic entries only.
 */
describe("item verdict", () => {
  const id = { id: "frost-wave", from: "item" };

  it("its vocabulary is the schema's", () => {
    expect(VERDICT_STATUSES).toEqual(["rules", "engine", "data", "none"]);
    expect(VERDICT_LAYERS).toEqual(["text", "enchant", "shipped", "registered", "world", "item"]);
    expect(DATA_ONLY_KEYS.filter(k => !ENTRY_KEYS.includes(k))).toEqual([]);
  });

  it("no layer, no activity: none", () => {
    const v = verdictFrom({ identifier: { id: null, from: null } });
    expect(v).toEqual({ status: "none", applies: true, withoutDas: false, handled: [], identifier: null, identifierFrom: null, alias: null, layers: [], keys: [],
      dataOnly: false, data: { activities: {}, effects: 0 }, unresolved: [], selectors: [], roles: [] });
  });

  it("no rule but activities: data, with the activities counted by type", () => {
    const v = verdictFrom({ identifier: id, layers: [{ layer: "shipped", entry: null }], activities: ["attack", "save", "save"], effects: 2 });
    expect(v.status).toBe("data");
    expect(v.layers).toEqual([]);
    expect(v.data).toEqual({ activities: { attack: 1, save: 2 }, effects: 2 });
    expect(v.identifier).toBe("frost-wave");
    expect(v.identifierFrom).toBe("item");
  });

  it("no rule, but the engine handles the item in its own code: engine, with what it does", () => {
    const v = verdictFrom({ identifier: { id: "multiattack", from: "item" }, activities: ["utility"], handled: ["multiattack", "multiattack"] });
    expect(v.status).toBe("engine");
    expect(v.handled).toEqual(["multiattack"]);
    const ruled = verdictFrom({ identifier: id, layers: [{ layer: "shipped", entry: { noReactions: true } }], handled: ["inCode"] });
    expect(ruled.status).toBe("rules");
    expect(ruled.handled).toEqual(["inCode"]);
    expect(verdictFrom({ identifier: id, activities: ["save"], handled: [] }).status).toBe("data");
  });

  it("an entry that only repairs data is not an automated item", () => {
    const v = verdictFrom({ identifier: id, layers: [{ layer: "shipped", entry: { dataFixes: [{ path: "system.x", value: 1 }] } }], activities: ["save"] });
    expect(v.status).toBe("data");
    expect(v.dataOnly).toBe(true);
    expect(v.keys).toEqual(["dataFixes"]);
    expect(verdictFrom({ identifier: id, layers: [{ layer: "shipped", entry: { dataFixes: [] } }] }).status).toBe("none");
  });

  it("rules: each layer that declares something, with its source and its keys in schema order", () => {
    const v = verdictFrom({ identifier: id, applies: false, layers: [
      { layer: "text", entry: null },
      { layer: "shipped", entry: { recast: true, triggers: [{ on: "hit" }] } },
      { layer: "registered", source: "pack:winter", entry: { aura: { radius: 10 } } },
      { layer: "world", entry: {} },
      { layer: "item", entry: { halfOnMiss: true, notAKey: 1 } }
    ] });
    expect(v.status).toBe("rules");
    expect(v.applies).toBe(false);
    expect(v.layers).toEqual([
      { layer: "shipped", source: null, keys: ["triggers", "recast"], redundant: [], unresolved: [] },
      { layer: "registered", source: "pack:winter", keys: ["aura"], redundant: [], unresolved: [] },
      { layer: "item", source: null, keys: ["halfOnMiss"], redundant: [], unresolved: [] }
    ]);
    expect(v.keys.sort()).toEqual(["aura", "halfOnMiss", "recast", "triggers"]);
    expect(v.dataOnly).toBe(false);
  });

  it("redundant: a key whose value changes nothing over the layers below", () => {
    const v = verdictFrom({ identifier: id, layers: [
      { layer: "shipped", entry: { aura: { radius: 10, units: "ft" }, recast: true, triggers: [{ on: "hit", do: [{ type: "damage" }] }] } },
      // Same reading: a shallow key that repeats one field, a replaced key with the same value, the same list written in another key order.
      { layer: "registered", source: "pack:a", entry: { aura: { units: "ft" }, recast: true, triggers: [{ do: [{ type: "damage" }], on: "hit" }] } },
      // Another reading: one field changes, one key is new.
      { layer: "registered", source: "pack:b", entry: { aura: { radius: 30 }, recast: true, halfOnMiss: true } }
    ] });
    expect(v.layers[1].redundant).toEqual(["triggers", "aura", "recast"]);
    expect(v.layers[2].redundant).toEqual(["recast"]);
    expect(v.layers[0].redundant).toEqual([]);
  });

  it("an unknown layer is a programming error", () => {
    expect(() => verdictFrom({ identifier: id, layers: [{ layer: "module", entry: { recast: true } }] })).toThrow(/unknown layer/);
  });
});
