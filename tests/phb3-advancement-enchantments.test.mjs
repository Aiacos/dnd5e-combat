/**
 * Issue #361: the World diagnostic's `phb3-items` check and `modify-item` undid each other — an enchantment put by another item's
 * ModifyItem advancement (Mage Hand Legerdemain on Mage Hand, Envenom Weapons on Cunning Strike) was an "effects changed" difference
 * from the Handbook, and the replacement dropped it.
 */
import { describe, it, expect } from "vitest";
import { phbDifferences, phbShape, advancementEnchantments, withoutAdvancementEnchantments, keepAdvancementEnchantments }
  from "../module/scripts/core/diagnostic/phb-update.mjs";

const reference = {
  system: { identifier: "cunning-strike", activities: { act1: { type: "utility" } } },
  effects: [{ _id: "own1", changes: [{ key: "a", type: "add", value: "1" }] }]
};
const enchantment = { _id: "ench1", type: "enchantment", flags: { dnd5e: { advancementOrigin: "feat1.adv1", sourceId: "x.ActiveEffect.e" } },
  system: { changes: [{ key: "name", type: "override", value: "x" }] } };
const riderEffect = { _id: "ride1", type: "base", flags: { dnd5e: { dependentOn: "ench1" } }, changes: [] };
const enchanted = () => ({
  system: { identifier: "cunning-strike", activities: { act1: { type: "utility" },
    poison1: { type: "save", flags: { dnd5e: { dependentOn: "ench1" } } } } },
  effects: [structuredClone(reference.effects[0]), structuredClone(enchantment), structuredClone(riderEffect)]
});

describe("issue #361: an enchantment from another item's ModifyItem advancement is not a difference from the Handbook", () => {
  it("finds the enchantment and its riders (activity and effect)", () => {
    expect(advancementEnchantments(enchanted(), reference)).toEqual({ effects: ["ench1", "ride1"], activities: ["poison1"] });
  });

  it("compared without them, the item is the Handbook's", () => {
    const own = enchanted();
    expect(phbDifferences(phbShape(own), phbShape(reference))).toEqual(["activities", "effects"]);
    expect(phbDifferences(phbShape(withoutAdvancementEnchantments(own, reference)), phbShape(reference))).toEqual([]);
  });

  it("a real difference is still seen", () => {
    const own = enchanted();
    own.system.identifier = "old-cunning-strike";
    expect(phbDifferences(phbShape(withoutAdvancementEnchantments(own, reference)), phbShape(reference))).toEqual(["identifier"]);
  });

  it("an effect without the advancement mark, or a rider of another effect, still counts", () => {
    const own = enchanted();
    own.effects.push({ _id: "hand1", changes: [] }, { _id: "ride2", flags: { dnd5e: { dependentOn: "other" } } });
    expect(advancementEnchantments(own, reference).effects).toEqual(["ench1", "ride1"]);
    expect(phbDifferences(phbShape(withoutAdvancementEnchantments(own, reference)), phbShape(reference))).toEqual(["effects"]);
  });

  it("a rider marked by a relative uuid is found too", () => {
    const own = enchanted();
    own.system.activities.poison1.flags.dnd5e.dependentOn = ".ActiveEffect.ench1";
    expect(advancementEnchantments(own, reference).activities).toEqual(["poison1"]);
  });

  it("nothing to drop: the same object comes back", () => {
    const own = structuredClone(reference);
    expect(withoutAdvancementEnchantments(own, reference)).toBe(own);
    expect(advancementEnchantments(own, reference)).toEqual({ effects: [], activities: [] });
  });

  it("the replacement keeps them under the same ids, without doubling", () => {
    const old = enchanted();
    const data = keepAdvancementEnchantments(structuredClone(reference), old);
    expect(data.effects.map(e => e._id)).toEqual(["own1", "ench1", "ride1"]);
    expect(Object.keys(data.system.activities)).toEqual(["act1", "poison1"]);
    expect(data.effects[1]).not.toBe(old.effects[1]);
    const twice = keepAdvancementEnchantments(structuredClone(data), old);
    expect(twice.effects.map(e => e._id)).toEqual(["own1", "ench1", "ride1"]);
    expect(phbDifferences(phbShape(withoutAdvancementEnchantments(data, reference)), phbShape(reference))).toEqual([]);
  });

  it("an item without them is replaced as before", () => {
    const data = structuredClone(reference);
    expect(keepAdvancementEnchantments(data, structuredClone(reference))).toEqual(reference);
  });
});
