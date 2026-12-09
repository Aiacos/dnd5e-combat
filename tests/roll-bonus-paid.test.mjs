import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { rollBonusFormula } from "../module/scripts/core/rolls/reroll.mjs";

const v = entry => validateEntry(entry, { facts: {} });

describe("§280 : relance payée par une activité, remboursement d'un test encore raté", () => {
  it("relance d'une sauvegarde ratée, payée par l'activité (bonus facultatif)", () => {
    expect(v({ rollBonus: { activity: "essaiActivite001", on: ["save"], reroll: {} } })).toEqual([]);
    expect(v({ rollBonus: { activity: "essaiActivite001", on: ["save"], reroll: { bonus: "2" }, abilities: ["str", "dex", "con"] } })).toEqual([]);
    expect(v({ rollBonus: { activity: "essaiActivite001", on: ["save"], reroll: { bonus: "2", during: "rage" } } })[0]).toMatch(/rollBonus/);
  });

  it("la forme sans activité reste celle de la Concentration fanatique", () => {
    expect(v({ rollBonus: { on: ["save"], reroll: { bonus: "@scale.barbarian.rage-damage", during: "rage" } } })).toEqual([]);
    expect(v({ rollBonus: { on: ["save"], reroll: { bonus: "2" } } })[0]).toMatch(/rollBonus/);
  });

  it("failRefund : seulement avec une activité, ni relance ni chance", () => {
    expect(v({ rollBonus: { activity: "essaiActivite001", on: ["check"], abilities: ["str", "cha"], failRefund: true } })).toEqual([]);
    expect(v({ rollBonus: { activity: "essaiActivite001", on: ["check"], luck: true, failRefund: true } })[0]).toMatch(/rollBonus/);
    expect(v({ rollBonus: { on: ["save"], reroll: { bonus: "2", during: "rage" }, failRefund: true } })[0]).toMatch(/rollBonus/);
  });
});

describe("#354: a roll bonus whose activity pays the use but carries no roll", () => {
  const rule = { activity: "essaiActivite001", on: ["save", "attack"], formula: "2d4" };

  it("`formula` is accepted with an activity, and only as a non-empty string", () => {
    expect(v({ rollBonus: rule })).toEqual([]);
    expect(v({ rollBonus: { ...rule, formula: "" } })[0]).toMatch(/rollBonus\.formula/);
    expect(v({ rollBonus: { ...rule, formula: 4 } })[0]).toMatch(/rollBonus\.formula/);
    expect(v({ rollBonus: { on: ["save"], reroll: { bonus: "2", during: "rage" }, formula: "2d4" } }).join(" ")).toMatch(/rollBonus\.formula/);
  });

  it("never with what replaces the die: luck, succeed, reroll", () => {
    for ( const extra of [{ luck: true }, { succeed: true }, { reroll: {} }] ) {
      expect(v({ rollBonus: { ...rule, on: ["save"], ...extra } }).join(" ")).toMatch(/rollBonus\.formula/);
    }
  });

  it("the rule's formula wins over the activity's; without one the activity's is read, as before", () => {
    expect(rollBonusFormula(rule, null)).toBe("2d4");
    expect(rollBonusFormula(rule, "1d10")).toBe("2d4");
    expect(rollBonusFormula({ activity: "essaiActivite001", on: ["save"] }, "1d10")).toBe("1d10");
    expect(rollBonusFormula({ activity: "essaiActivite001", on: ["save"] }, null)).toBeNull();
    expect(rollBonusFormula({ ...rule, formula: "  " }, "1d10")).toBe("1d10");
  });
});
