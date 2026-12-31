import { describe, expect, it } from "vitest";
import { refusesObject } from "../module/scripts/core/turn/objects.mjs";
import { buildEntry } from "../module/scripts/core/content/recipes.mjs";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

describe("Wind Walk (SRD 5.2): in cloud form, neither attack nor spell", () => {
  it("the bearer of the spell's effect can neither attack nor cast spells, as under Gaseous Form", () => {
    expect(CONTENT["wind-walk"].noAttacksOrSpells).toBe(true);
    expect(CONTENT["gaseous-form"].noAttacksOrSpells).toBe(true);
  });
});

describe("noObjects: a cloud uses none of the objects it carries (SPL-160)", () => {
  it("is declared by Gaseous Form and Wind Walk, and by nothing else", () => {
    expect(Object.keys(CONTENT).filter(k => CONTENT[k].noObjects).sort()).toEqual(["gaseous-form", "wind-walk"]);
    expect(validateEntry({ noObjects: true })).toEqual([]);
    expect(validateEntry({ noObjects: "yes" })).not.toEqual([]);
  });

  it("refuses a potion, a tool, a worn object; not a weapon, a spell or a feature", () => {
    for ( const type of ["consumable", "tool", "loot", "equipment", "container"] ) expect(refusesObject(CONTENT["gaseous-form"], type), type).toBe(true);
    for ( const type of ["weapon", "spell", "feat", undefined] ) expect(refusesObject(CONTENT["gaseous-form"], type), String(type)).toBe(false);
  });

  it("`noAttacksOrSpells` alone (a DAS · Homebrew restriction) leaves the objects usable", () => {
    const { entry } = buildEntry([{ type: "effectRestrictions", values: { restrictions: ["noAttacksOrSpells"] } }], { identifier: "essai" });
    expect(entry).toEqual({ noAttacksOrSpells: true });
    expect(refusesObject(entry, "consumable")).toBe(false);
    expect(refusesObject(undefined, "consumable")).toBe(false);
  });
});
