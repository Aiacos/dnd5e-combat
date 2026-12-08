import { describe, expect, it } from "vitest";
import { packOrigins } from "../module/scripts/core/effects/pack-origins.mjs";

describe("packOrigins (Arcana bench C3, Diviner Foresight)", () => {
  it("a compendium item, once", () => {
    const srd = "Compendium.dnd5e.spells24.Item.phbsplForesight0";
    expect(packOrigins([srd, srd, null, undefined])).toEqual([srd]);
  });
  it("an activity of a compendium item: the item", () => {
    expect(packOrigins(["Compendium.dnd5e.spells24.Item.phbsplForesight0.Activity.abcdefghijklmnop"]))
      .toEqual(["Compendium.dnd5e.spells24.Item.phbsplForesight0"]);
  });
  it("world and actor items, other documents: none", () => {
    expect(packOrigins(["Actor.abcdefghijklmnop.Item.abcdefghijklmnop", "Item.abcdefghijklmnop",
      "Compendium.dnd5e.monsters.Actor.abcdefghijklmnop", ""])).toEqual([]);
  });
});
