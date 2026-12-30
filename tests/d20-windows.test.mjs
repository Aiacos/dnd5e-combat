import { opensResolution, ownReactionSettlesFirst, targetWindowContext } from "../module/scripts/core/engine/triggers.mjs";
import { describe, it, expect } from "vitest";
import { activityOffered, riderActivity, rerollOffered, rollBonusAnswers, turnedToSuccess } from "../module/scripts/core/rolls/reroll.mjs";
import { keepsAllConcentration, validateKeepsConcentration } from "../module/scripts/core/spells/concentration.mjs";
import { effectHolds } from "../module/scripts/core/characters/feats.mjs";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { ROLL_BONUS_ON } from "../module/scripts/core/content/enums.mjs";

const ACT = "4A1lkH3i3azHU1YQ";
const OTHER = "lBoe8BJsaaF3iNPQ";

describe("rollBonus (Arcana lot 5): validation of the new options", () => {
  it("concentration is a kind of roll", () => {
    expect(ROLL_BONUS_ON).toContain("concentration");
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["concentration"] } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["concentration"], succeed: true } })).toEqual([]);
  });

  it("destroys: true, with an activity (bench C3, Lucky Foot)", () => {
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["check"], reroll: { natural: 1 }, destroys: true } })).toEqual([]);
    expect(validateEntry({ rollBonus: { activity: ACT, on: ["check"], destroys: "yes" } }).length).toBeGreaterThan(0);
    expect(validateEntry({ rollBonus: { reroll: { bonus: "1", during: "rage" }, on: ["save"], destroys: true } }).length).toBeGreaterThan(0);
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

describe("activityOffered (Arcana bench C3)", () => {
  it("an activity dnd5e hides (a rider not unlocked yet) is not offered", () => {
    expect(activityOffered({ canUse: false })).toBe(false);
    expect(activityOffered({ canUse: true })).toBe(true);
  });
  it("no activity, or one that does not say, answers as before", () => {
    expect(activityOffered(undefined)).toBe(true);
    expect(activityOffered({})).toBe(true);
  });
});

describe("riderActivity (Arcana bench C3, Keyholes Dagger's Reroll Miss)", () => {
  const original = { id: "qfmc0Sg3JfofU8f4", type: "utility", name: "Reroll Miss", isRider: true, flags: {} };
  const copy = { id: "EuKPInPog5sl0Q4M", type: "utility", name: "Reroll Miss", isRider: false, flags: { dnd5e: { dependentOn: "p3hD0sXi9Z71qp4V" } } };
  const other = { id: "sDQSxCglb00a4wqc0", type: "enchant", name: "Transform Weapon (Many)", isRider: false, flags: { dnd5e: { dependentOn: "p3hD0sXi9Z71qp4V" } } };
  it("a rider unlocked by its enchantment: the copy", () => {
    expect(riderActivity(original, [original, other, copy])).toBe(copy);
  });
  it("a rider not unlocked yet: the hidden original", () => {
    expect(riderActivity(original, [original, other])).toBe(original);
  });
  it("an ordinary activity, or none: unchanged", () => {
    const plain = { id: "a", type: "utility", name: "Reroll Miss", isRider: false };
    expect(riderActivity(plain, [plain, copy])).toBe(plain);
    expect(riderActivity(undefined, [copy])).toBe(null);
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

describe("ownReactionSettlesFirst (Arcana bench C3, Martialist's Quarterstaff Trip)", () => {
  it("the attacker's own reaction with a usage card: waited for", () => {
    expect(ownReactionSettlesFirst({ own: true, message: "EYQm8xqBdcyVtRpl" })).toBe(true);
  });
  it("another creature's reaction, or no card: not waited for", () => {
    expect(ownReactionSettlesFirst({ own: false, message: "EYQm8xqBdcyVtRpl" })).toBe(false);
    expect(ownReactionSettlesFirst({ own: true, message: null })).toBe(false);
    expect(ownReactionSettlesFirst()).toBe(false);
  });
});

describe("opensResolution (Core#515: nothing to wait for on a card that rolls nothing)", () => {
  const target = { token: "Scene.s.Token.t" };
  it("a use the engine does not read (utility with no effect: Tides of Chaos): no resolution", () => {
    expect(opensResolution(null)).toBe(false);
  });
  it("a save on designated targets (Martialist's Trip), or an attack: a resolution", () => {
    expect(opensResolution({ targets: [target], plan: { save: { dc: 13 } } })).toBe(true);
    expect(opensResolution({ targets: [], plan: { attack: true } })).toBe(true);
  });
  it("no target and no attack: nothing to resolve, unless an area is still to be placed", () => {
    expect(opensResolution({ targets: [], plan: { save: { dc: 13 } } })).toBe(false);
    expect(opensResolution({ targets: [], area: true, plan: { save: { dc: 13 } } })).toBe(true);
  });
});

describe("targetWindowContext (Arcana bench C3, Trip Save on the hit)", () => {
  it("the reactor is the window's target and its self", () => {
    const actor = { name: "Magicien" }, token = { id: "w" }, source = { name: "Bandit" }, sourceToken = { id: "b" };
    const c = targetWindowContext({ actor, token, source, sourceToken, activity: "act" });
    expect(c).toMatchObject({ target: actor, targetToken: token, self: actor, selfToken: token, source, sourceToken, activity: "act" });
  });
  it("a window's own facts come last", () => {
    expect(targetWindowContext({ actor: {}, extra: { resolution: "r" } }).resolution).toBe("r");
  });
});
