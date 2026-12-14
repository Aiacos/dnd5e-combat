import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { sourceKeys } from "../module/scripts/core/content/source-keys.mjs";
import { CONTENT, SOURCES } from "../module/scripts/content/index.mjs";

const weapon = types => ({ system: { damage: { base: { number: 3, denomination: 6, bonus: "", types } }, activities: {} } });
const BESTIARY = "Compendium.dnd-phandelver-below.pbso-bestiary.Actor";
const FIXES = [["projected-claw", "psychic"], ["pbso-troglodyte-bite", "piercing"], ["pbso-water-weird-constrict", "bludgeoning"]];

describe("#355: Phandelver and Below attacks shipped with dice and no damage type", () => {
  it("the weapon's own dice take the type; a typed copy is left alone", () => {
    for ( const [id, type] of FIXES ) {
      expect(validateDataFixes(CONTENT[id].dataFixes), id).toEqual([]);
      expect(dataFixPlan(weapon([]), CONTENT[id].dataFixes).item, id).toEqual({ "system.damage.base.types": [type] });
      expect(planIsEmpty(dataFixPlan(weapon(["acid"]), CONTENT[id].dataFixes)), id).toBe(true);
    }
  });

  it("the Troglodyte's Bite and the Water Weird's Constrict are known by their source, dropped alone or on the creature's sheet", () => {
    const known = o => sourceKeys(o).map(k => SOURCES[k]).find(Boolean) ?? null;
    for ( const [actor, item, id] of [["pbsoTroglodyte00", "ZZRSrIYKijnvt7Av", "pbso-troglodyte-bite"],
      ["pbsoWaterWeird00", "t9sY6EXCDrZ1Gsu2", "pbso-water-weird-constrict"]] ) {
      expect(known({ itemSource: `${BESTIARY}.${actor}.Item.${item}`, itemId: "newItemId0000000", actorId: "someWorldActor00" })).toBe(id);
      expect(known({ itemId: item, actorSource: `${BESTIARY}.${actor}`, actorId: "someWorldActor00" })).toBe(id);
      // The same item id on another creature, and the shared identifiers themselves, get no fix of the weapon's dice.
      expect(known({ itemId: item, actorId: "someWorldActor00" })).toBeNull();
    }
    // (Another book may fix one of their activities by its id, as the Tomb of Annihilation does for `bite`: only the weapon's own dice matter.)
    for ( const shared of ["bite", "constrict"] ) {
      expect((CONTENT[shared]?.dataFixes ?? []).filter(f => f.path === "system.damage.base.types"), shared).toEqual([]);
    }
  });
});
