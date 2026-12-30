import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { holds } from "../module/scripts/core/engine/triggers.mjs";
import { armorEnds } from "../module/scripts/core/effects/endings.mjs";
import { TASHAS } from "../module/scripts/content/tashas.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

// Issue #472: the 2014 Bladesinger of Tasha's Cauldron of Everything shares the names of its three songs with the 2024 Bladesinger
// of Heroes of Faerun. Each Tasha's item is bound to an identifier of its own by its compendium source; pages and values only.

const FACTS = Object.fromEntries(["self.hasEffect", "source.hasEffect", "activity.isWeapon", "activity.isMelee"].map(k => [k, true]));
const SONGS = { tcoeblaBladesong: "tce-bladesong", tcoeblaDefenseSo: "tce-song-of-defense", tcoeblaVictorySo: "tce-song-of-victory" };

describe("Tasha's 2014 Bladesinger: identifiers by source", () => {
  it("binds the three items of the module to identifiers of their own", () => {
    for ( const [id, identifier] of Object.entries(SONGS) ) expect(SOURCE_IDENTIFIERS[id]).toBe(identifier);
  });

  it("leaves the 2024 entries as they are, under the plain identifiers", () => {
    expect(CONTENT["bladesong"].endsWhen.armor).toBe("any");
    expect(CONTENT["bladesong"].regainOnSlotRecovery).toBe(1);
    expect(CONTENT["song-of-victory"].afterCast).toBeTruthy();
  });

  it("declares valid entries", () => {
    for ( const identifier of Object.values(SONGS) ) expect(validateEntry(TASHAS[identifier], { facts: FACTS })).toEqual([]);
  });
});

describe("Tasha's 2014 Bladesong: what ends it", () => {
  const rule = TASHAS["tce-bladesong"].endsWhen;

  it("ends on medium or heavy armor, not on light armor", () => {
    expect(armorEnds(rule.armor, "light")).toBe(false);
    expect(armorEnds(rule.armor, "medium")).toBe(true);
    expect(armorEnds(rule.armor, "heavy")).toBe(true);
  });

  it("opposite: the 2024 song ends on light armor too", () => {
    expect(armorEnds(CONTENT["bladesong"].endsWhen.armor, "light")).toBe(true);
  });

  it("ends on a Shield, a two-handed weapon attack and Incapacitated, as the 2024 song", () => {
    expect(rule).toMatchObject({ shield: true, twoHanded: true, incapacitated: "bearer" });
  });

  it("has neither the 2024 recovery with Arcane Recovery nor Intelligence for weapon attacks", () => {
    expect("regainOnSlotRecovery" in TASHAS["tce-bladesong"]).toBe(false);
    expect("weaponAbilityIfHigher" in TASHAS["tce-bladesong"]).toBe(false);
  });

  it("refuses a list that names something else than a weight of armor", () => {
    expect(validateEntry({ endsWhen: { armor: ["medium", "shield"] } }, { facts: FACTS })).not.toEqual([]);
    expect(validateEntry({ endsWhen: { armor: [] } }, { facts: FACTS })).not.toEqual([]);
    expect(validateEntry({ endsWhen: { armor: ["medium", "heavy"] } }, { facts: FACTS })).toEqual([]);
  });
});

describe("Tasha's 2014 Songs of Defense and of Victory", () => {
  it("Song of Defense: a reduction of five times the slot's level, only while the 2014 song is on", () => {
    const [trigger] = TASHAS["tce-song-of-defense"].triggers;
    expect(trigger.on).toBe("takesDamage");
    expect(trigger.do).toEqual([{ type: "reduce", formula: "5 * @level", slot: { min: 1 } }]);
    expect(holds(trigger.if, { "self.hasEffect": id => id === "tce-bladesong" })).toBe(true);
    expect(holds(trigger.if, { "self.hasEffect": id => id === "bladesong" })).toBe(false);
    expect(holds(trigger.if, { "self.hasEffect": () => false })).toBe(false);
  });

  it("Song of Victory: the Intelligence modifier, 1 at least, on a melee weapon's damage while the 2014 song is on", () => {
    const [trigger] = TASHAS["tce-song-of-victory"].triggers;
    expect(trigger.on).toBe("preDamageRoll");
    expect(trigger.do).toEqual([{ type: "damage", formula: "max(@abilities.int.mod, 1)", damageType: "weapon" }]);
    const facts = ({ weapon=true, melee=true, song=true }={}) => ({ "activity.isWeapon": weapon, "activity.isMelee": melee, "source.hasEffect": id => song && (id === "tce-bladesong") });
    expect(holds(trigger.if, facts())).toBe(true);
    expect(holds(trigger.if, facts({ melee: false }))).toBe(false);
    expect(holds(trigger.if, facts({ weapon: false }))).toBe(false);
    expect(holds(trigger.if, facts({ song: false }))).toBe(false);
  });

  it("is nothing like the 2024 Song of Victory, which stays an attack after a spell", () => {
    expect("afterCast" in TASHAS["tce-song-of-victory"]).toBe(false);
  });
});
