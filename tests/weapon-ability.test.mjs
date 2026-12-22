import { describe, it, expect } from "vitest";
import { offerAbilityChanges } from "../module/scripts/core/characters/weapon-ability.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

const BETTER = "max(@abilities.str.mod, @attributes.spell.mod)";
const none = { key: "activities[attack].attack.ability", type: "override", value: "none", phase: "initial" };
const bonuses = ["activities[attack].attack.bonus", "system.damage.base.bonus", "system.damage.versatile.bonus"]
  .map(key => ({ key, type: "add", value: BETTER, phase: "initial" }));
const die = { key: "system.damage.base.denomination", type: "override", value: 8, phase: "initial" };

describe("Shillelagh: the spell's ability offered instead of a flat bonus", () => {
  it("names the ability and takes the three flat bonuses out", () => {
    expect(offerAbilityChanges([die, none, ...bonuses], "wis")).toEqual([die,
      { key: "activities[attack].attack.abilities", type: "add", value: "wis", phase: "initial" }]);
  });
  it("keeps a bonus of another formula", () => {
    const other = { key: "system.damage.base.bonus", type: "add", value: "1" };
    expect(offerAbilityChanges([none, ...bonuses, other], "wis")).toContain(other);
  });
  it("touches nothing when a flat bonus is missing: the modifier would count twice, or not at all", () => {
    expect(offerAbilityChanges([none, ...bonuses.slice(1)], "wis")).toBeNull();
    expect(offerAbilityChanges([none], "wis")).toBeNull();
    expect(offerAbilityChanges(bonuses, "wis")).toBeNull();
  });
  it("shipped content", () => {
    expect(CONTENT.shillelagh.weaponAbilityIfHigher).toBe("spellcasting");
    expect(CONTENT["pact-of-the-blade"].pact.ability).toBe("cha");
  });
});
