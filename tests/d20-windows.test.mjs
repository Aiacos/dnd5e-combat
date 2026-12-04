import { describe, it, expect } from "vitest";
import { rerollOffered, rollBonusAnswers, turnedToSuccess } from "../module/scripts/core/reroll.mjs";
import { keepsAllConcentration, validateKeepsConcentration } from "../module/scripts/core/concentration.mjs";
import { effectHolds } from "../module/scripts/core/feats.mjs";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content.mjs";
import { ROLL_BONUS_ON } from "../module/scripts/core/content/enums.mjs";

const ACT = "4A1lkH3i3azHU1YQ";
const OTHER = "lBoe8BJsaaF3iNPQ";

describe("rollBonus (Arcana lot 5): validation of the new options", () => {
  it("concentration is a kind of roll", () => {
    expect(ROLL_BONUS_ON).toContain("concentration");
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["concentration"] } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["concentration"], succeed: true } })).toEqual([]);
  });

  it("reroll.natural: 1–20, paid by an activity, not with sets", () => {
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["check", "save"], reroll: { natural: 1 } } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], reroll: { natural: 0 } } }).length).toBeGreaterThan(0);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], reroll: { natural: 1, sets: 20 } } }).length).toBeGreaterThan(0);
    expect(validateEntry({ rollBonus: { on: ["save"], reroll: { natural: 1, bonus: "1", during: "rage" } } }).length).toBeGreaterThan(0);
  });

  it("magic only on saves, withItem only on attacks", () => {
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], magic: true } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["check"], magic: true } }).join()).toMatch(/rollBonus\.magic/);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["attack"], withItem: true } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], withItem: true } }).join()).toMatch(/rollBonus\.withItem/);
  });

  it("others: { range, units } with an activity, on save / check / attack; then: an activity", () => {
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], others: { range: 30, units: "ft" } } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["initiative"], others: { range: 30, units: "ft" } } }).join()).toMatch(/rollBonus\.others/);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], others: { range: 0, units: "ft" } } }).join()).toMatch(/rollBonus\.others/);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], reroll: { advantage: true }, then: OTHER } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["save"], then: "short" } }).join()).toMatch(/rollBonus\.then/);
  });

  it("afterRollBonus: { item, activity }", () => {
    expect(ENTRY_KEYS).toContain("afterRollBonus");
    expect(validateEntry({ afterRollBonus: { item: "indomitable", activity: OTHER } })).toEqual([]);
    expect(validateEntry({ afterRollBonus: { item: "indomitable" } }).join()).toMatch(/afterRollBonus/);
  });
});

describe("rollBonus (Arcana lot 5): which rolls a rule answers", () => {
  it("non-regression: a rule without the new options answers its own rolls as before, never another creature's", () => {
    const plain = { activity: ACT, on: ["save"] };
    expect(rollBonusAnswers(plain, {})).toBe(true);
    expect(rollBonusAnswers(plain, { magical: false, withItem: false })).toBe(true);
    expect(rollBonusAnswers(plain, { magical: true, withItem: true })).toBe(true);
    expect(rollBonusAnswers(plain, { helping: true })).toBe(false);
  });

  it("magic: only a save against magic", () => {
    expect(rollBonusAnswers({ magic: true }, { magical: true })).toBe(true);
    expect(rollBonusAnswers({ magic: true }, { magical: false })).toBe(false);
  });

  it("withItem: only an attack with the rule's item", () => {
    expect(rollBonusAnswers({ withItem: true }, { withItem: true })).toBe(true);
    expect(rollBonusAnswers({ withItem: true }, { withItem: false })).toBe(false);
  });

  it("others: the bearer's own roll and another creature's", () => {
    const rule = { others: { range: 30, units: "ft" } };
    expect(rollBonusAnswers(rule, {})).toBe(true);
    expect(rollBonusAnswers(rule, { helping: true })).toBe(true);
  });
});

describe("reroll.natural (Arcana lot 5)", () => {
  it("offered on that natural d20 only, DC known or not, success or not", () => {
    expect(rerollOffered({ natural: 1 }, { d20: 1, total: 6, needed: 10 })).toBe(true);
    expect(rerollOffered({ natural: 1 }, { d20: 1, total: 12, needed: 10 })).toBe(true);
    expect(rerollOffered({ natural: 1 }, { d20: 1, total: 6, needed: null })).toBe(true);
    expect(rerollOffered({ natural: 1 }, { d20: 2, total: 7, needed: 10 })).toBe(false);
  });

  it("non-regression: without natural, a failure against a known DC, as before", () => {
    expect(rerollOffered({}, { d20: 1, total: 6, needed: 10 })).toBe(true);
    expect(rerollOffered({}, { d20: 15, total: 20, needed: 10 })).toBe(false);
    expect(rerollOffered({}, { d20: 1, total: 6, needed: null })).toBe(false);
    expect(rerollOffered({ sets: 20 }, { d20: 3, total: 6, needed: null })).toBe(true);
  });
});

describe("turnedToSuccess (then, afterRollBonus)", () => {
  it("a failure that the die turns into a success, DC known", () => {
    expect(turnedToSuccess({ total: 8, added: 3, needed: 10 })).toBe(true);
    expect(turnedToSuccess({ total: 8, added: 1, needed: 10 })).toBe(false);
    expect(turnedToSuccess({ total: 12, added: 3, needed: 10 })).toBe(false);
    expect(turnedToSuccess({ total: 8, added: 3, needed: null })).toBe(false);
  });
});

describe("keepsConcentration (Arcana lot 5)", () => {
  const sources = [{ id: "hunters-mark", school: "div" }];
  it("non-regression: a list of identifiers, every concentration from them", () => {
    expect(keepsAllConcentration(["hunters-mark"], sources)).toBe(true);
    expect(keepsAllConcentration(["hunters-mark"], [...sources, { id: "bless", school: "enc" }])).toBe(false);
    expect(keepsAllConcentration(undefined, sources)).toBe(false);
    expect(keepsAllConcentration(["hunters-mark"], [])).toBe(false);
  });

  it("true: every concentration; { school }: on spells of that school only", () => {
    expect(keepsAllConcentration(true, [{ id: "bless", school: "enc" }])).toBe(true);
    expect(keepsAllConcentration({ school: "con" }, [{ id: "summon-fey", school: "con" }])).toBe(true);
    expect(keepsAllConcentration({ school: "con" }, [{ id: "summon-fey", school: "con" }, { id: "bless", school: "enc" }])).toBe(false);
    expect(keepsAllConcentration({ school: ["con", "evo"] }, [{ id: "x", school: "evo" }])).toBe(true);
  });

  it("validation", () => {
    expect(validateKeepsConcentration(["hunters-mark"])).toEqual([]);
    expect(validateKeepsConcentration(true)).toEqual([]);
    expect(validateKeepsConcentration({ school: "con" })).toEqual([]);
    expect(validateKeepsConcentration({ school: "nope" })).toHaveLength(1);
    expect(validateKeepsConcentration(false)).toHaveLength(1);
    expect(validateKeepsConcentration([])).toHaveLength(1);
  });
});

describe("effectWhile (Arcana lot 5): concentratingOn, boosted", () => {
  it("concentrating on a spell of the school, and the ability the item raised", () => {
    const rule = { concentratingOn: ["con"], boosted: "int" };
    expect(effectHolds(rule, { concentrationSchools: ["con"], boosted: "int" })).toBe(true);
    expect(effectHolds(rule, { concentrationSchools: ["enc"], boosted: "int" })).toBe(false);
    expect(effectHolds(rule, { concentrationSchools: [], boosted: "int" })).toBe(false);
    expect(effectHolds(rule, { concentrationSchools: ["con"], boosted: "wis" })).toBe(false);
  });

  it("non-regression: a rule without them does not read them", () => {
    expect(effectHolds({ inCombat: true }, { inCombat: true })).toBe(true);
    expect(effectHolds({}, {})).toBe(true);
  });

  it("validation", () => {
    expect(validateEntry({ effectWhile: { WJfdyURr8FrC18XC: { if: { concentratingOn: ["con"], boosted: "int" } } } })).toEqual([]);
    expect(validateEntry({ effectWhile: { WJfdyURr8FrC18XC: { if: { concentratingOn: ["nope"] } } } }).length).toBeGreaterThan(0);
    expect(validateEntry({ effectWhile: { WJfdyURr8FrC18XC: { if: { boosted: "luck" } } } }).length).toBeGreaterThan(0);
  });
});
