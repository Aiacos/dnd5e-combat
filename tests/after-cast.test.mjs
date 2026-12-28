import { describe, it, expect } from "vitest";
import { validateAfterCast, afterCastRules, afterCastActivities, castMatches, afterCastAction, startsCast, scalingFor, healBonusRoll, rolledActivity, SPELL_SCHOOLS } from "../module/scripts/core/spells/after-cast.mjs";
import { BARD } from "../module/scripts/content/bard.mjs";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";

const ACT = "fnMTCyaHQHia4qsV";
/** A cast as the adapter describes it: a 2nd-level Abjuration spell, one action, with a slot, on the caster's turn. */
const cast = (more={}) => ({ isSpell: true, school: "abj", level: 2, slot: true, castTime: "action", does: [], ownTurn: true, ...more });

describe("afterCast: validation", () => {
  it("is an entry key, validated by validateEntry", () => {
    expect(ENTRY_KEYS).toContain("afterCast");
    expect(validateEntry({ afterCast: { activity: ACT, school: "abj", slot: true, scaling: "slot", target: "creature" } })).toEqual([]);
    expect(validateEntry({ afterCast: { activity: ACT, school: "nope" } })[0]).toMatch(/afterCast\.school/);
  });

  it("accepts one rule or a list, and every filter in its allowed values", () => {
    expect(validateAfterCast([{ regain: true, school: "div", slot: true }, { activity: ACT, castTime: ["action", "bonus"], does: ["heal", "cure"], ownTurn: true, minLevel: 1, ask: false }])).toEqual([]);
    expect(validateAfterCast({ activity: ACT, target: "spellTarget", creatureTypes: ["undead"] }, "", ["undead", "humanoid"])).toEqual([]);
  });

  it("refuses a rule with neither activity nor regain, or with both", () => {
    expect(validateAfterCast({ school: "abj" })[0]).toMatch(/an activity to offer or play, or regain/);
    expect(validateAfterCast({ activity: ACT, regain: true }).join()).toMatch(/activity or regain, not both/);
  });

  it("refuses unknown keys and wrong values", () => {
    const errors = validateAfterCast({ activity: ACT, when: "now", ask: true, scaling: 2, slot: false, minLevel: 10, castTime: "minute", does: "kill", ownTurn: false, target: "ally" });
    for ( const key of ["when", "ask", "scaling", "slot", "minLevel", "castTime", "does", "ownTurn", "target"] ) expect(errors.join("\n")).toMatch(new RegExp(`afterCast\\.${key}`));
  });

  it("creature types only with a chosen creature, and known ones", () => {
    expect(validateAfterCast({ activity: ACT, creatureTypes: ["undead"] }).join()).toMatch(/only with target/);
    expect(validateAfterCast({ activity: ACT, target: "creature", creatureTypes: ["ghost"] }, "", ["undead"]).join()).toMatch(/creatureTypes/);
  });

  it("a regain asks nothing and targets nobody", () => {
    expect(validateAfterCast({ regain: true, ask: false }).join()).toMatch(/regain takes no/);
  });

  it("restore: another activity, with one that is offered", () => {
    const BACK = "hsZoqtAmzcrIkR2o";
    expect(validateAfterCast({ activity: ACT, restore: BACK, slot: "spent", target: "creature" })).toEqual([]);
    expect(validateAfterCast({ activity: ACT, restore: ACT }).join()).toMatch(/restore: the id of another activity/);
    expect(validateAfterCast({ activity: ACT, restore: "short" }).join()).toMatch(/restore: the id of another activity/);
    expect(validateAfterCast({ activity: ACT, restore: BACK, ask: false }).join()).toMatch(/restore goes with an activity that is offered/);
    expect(validateAfterCast({ regain: true, restore: BACK }).join()).toMatch(/restore goes with an activity that is offered/);
  });

  it("slot: true or \"spent\", nothing else", () => {
    expect(validateAfterCast({ activity: ACT, slot: "spent" })).toEqual([]);
    expect(validateAfterCast({ activity: ACT, slot: "free" }).join()).toMatch(/afterCast\.slot/);
  });

  it("knows the eight schools", () => {
    expect(SPELL_SCHOOLS).toEqual(["abj", "con", "div", "enc", "evo", "ill", "nec", "trs"]);
  });
});

describe("afterCast: which casts count", () => {
  it("no filter: any spell, cantrips included; never something else", () => {
    expect(castMatches({ activity: ACT }, cast({ level: 0, slot: false }))).toBe(true);
    expect(castMatches({ activity: ACT }, { ...cast(), isSpell: false })).toBe(false);
    expect(castMatches({ activity: ACT }, null)).toBe(false);
  });

  it("school: one or a list", () => {
    expect(castMatches({ school: "abj" }, cast())).toBe(true);
    expect(castMatches({ school: "nec" }, cast())).toBe(false);
    expect(castMatches({ school: ["nec", "abj"] }, cast())).toBe(true);
  });

  it("slot: a cantrip or a cast without slot does not count", () => {
    expect(castMatches({ slot: true }, cast())).toBe(true);
    expect(castMatches({ slot: true }, cast({ level: 0, slot: false }))).toBe(false);
    expect(castMatches({ slot: true }, cast({ slot: false }))).toBe(false);
  });

  it("slot \"spent\": only a cast that really spent a slot, whatever way the spell is prepared", () => {
    expect(castMatches({ slot: "spent" }, cast({ slotSpent: true }))).toBe(true);
    expect(castMatches({ slot: "spent" }, cast({ slotSpent: false }))).toBe(false);
    expect(castMatches({ slot: "spent" }, cast())).toBe(false);
    expect(castMatches({ slot: true }, cast({ slotSpent: false }))).toBe(true);   // its meaning is unchanged
  });

  it("minLevel reads the cast level, not the base level", () => {
    expect(castMatches({ minLevel: 3 }, cast({ level: 3 }))).toBe(true);
    expect(castMatches({ minLevel: 3 }, cast({ level: 2 }))).toBe(false);
  });

  it("castTime: the casting activity's activation", () => {
    expect(castMatches({ castTime: "action" }, cast())).toBe(true);
    expect(castMatches({ castTime: "action" }, cast({ castTime: "bonus" }))).toBe(false);
    expect(castMatches({ castTime: ["bonus", "reaction"] }, cast({ castTime: "reaction" }))).toBe(true);
  });

  it("does: any of the listed kinds", () => {
    expect(castMatches({ does: ["heal", "cure"] }, cast({ does: ["cure"] }))).toBe(true);
    expect(castMatches({ does: ["heal", "cure"] }, cast({ does: [] }))).toBe(false);
    expect(castMatches({ does: "summon" }, cast({ does: ["summon"] }))).toBe(true);
  });

  it("ownTurn", () => {
    expect(castMatches({ ownTurn: true }, cast({ ownTurn: false }))).toBe(false);
    expect(castMatches({ ownTurn: true }, cast())).toBe(true);
  });
});

describe("afterCast: what it does", () => {
  it("offer by default, play without asking, regain", () => {
    expect(afterCastAction({ activity: ACT }, cast())).toBe("offer");
    expect(afterCastAction({ activity: ACT, ask: false }, cast())).toBe("play");
    expect(afterCastAction({ regain: true }, cast())).toBe("regain");
    expect(afterCastAction({ regain: true, school: "div" }, cast())).toBeNull();
  });

  it("scaling \"slot\": @scaling equals the slot level (dnd5e adds 1 to the steps)", () => {
    expect(scalingFor({ scaling: "slot" }, cast({ level: 4 }))).toBe(3);
    expect(scalingFor({ scaling: "slot" }, cast({ level: 1 }))).toBe(0);
    expect(scalingFor({}, cast({ level: 4 }))).toBeUndefined();
  });

  it("afterCastRules: always a list", () => {
    expect(afterCastRules(undefined)).toEqual([]);
    expect(afterCastRules({ regain: true })).toEqual([{ regain: true }]);
    expect(afterCastRules([{ regain: true }, { activity: ACT }])).toHaveLength(2);
  });
});

describe("afterCast: several activities", () => {
  it("a list of activities, chosen in one question, on the caster only", () => {
    expect(validateAfterCast({ activity: [ACT, "ZQY4aoUzOWHsJ6Bc"], school: "nec", slot: true })).toEqual([]);
    expect(validateAfterCast({ activity: [ACT, "ZQY4aoUzOWHsJ6Bc"], target: "creature" }).join()).toMatch(/a list only with target "self"/);
    expect(validateAfterCast({ activity: [ACT, ACT] }).join()).toMatch(/afterCast\.activity/);
    expect(afterCastActivities({ activity: ACT })).toEqual([ACT]);
    expect(afterCastActivities({ regain: true })).toEqual([]);
  });
});

describe("afterCast: healBonus roll", () => {
  it("carries the activity's roll data (dnd5e builds every roll with config.data.roll)", () => {
    const data = { classes: { wizard: { levels: 5 } } };
    expect(healBonusRoll(3, ["healing"], data)).toEqual({ parts: ["3"], data, options: { type: "healing", types: ["healing"] } });
  });
  it("defaults to healing, and is null without a bonus", () => {
    expect(healBonusRoll(2, [], null)).toEqual({ parts: ["2"], data: {}, options: { type: "healing", types: ["healing"] } });
    expect(healBonusRoll(0, ["healing"], {})).toBe(null);
  });
});

describe("afterCast: the healing is rolled at the use's level", () => {
  it("rolls on the usage card's scaled activity", () => {
    const scaled = { id: "scaled" };
    let asked = null;
    const used = { message: { getAssociatedActivity: opts => { asked = opts; return scaled; } } };
    expect(rolledActivity(used, { id: "base" })).toBe(scaled);
    expect(asked).toEqual({ scaled: true });
  });
  it("falls back on the activity itself", () => {
    const base = { id: "base" };
    expect(rolledActivity({ message: {} }, base)).toBe(base);
    expect(rolledActivity(null, base)).toBe(base);
  });
});

describe("startsCast — the cast's own card, not one that follows it", () => {
  it("a plain usage card starts the cast", () => {
    expect(startsCast({})).toBe(true);
    expect(startsCast(undefined)).toBe(true);
    expect(startsCast({ resolution: {}, spent: {} })).toBe(true);
  });
  it("a zone's replay, a save asked again, one more dart of Magic Missile: not a new cast (bench C5)", () => {
    expect(startsCast({ areaTick: { event: "enter" } })).toBe(false);
    expect(startsCast({ resave: true })).toBe(false);
    expect(startsCast({ projectileOf: "saSniHIFiKkQR1o9" })).toBe(false);
  });
});

describe("afterCast: Beguiling Magic (College of Glamour)", () => {
  const rule = BARD["beguiling-magic"].afterCast;
  const spent = more => cast({ school: "enc", slotSpent: true, ...more });

  it("is valid, offered (never played), on a chosen creature, with the use restored by its other activity", () => {
    expect(validateAfterCast(rule)).toEqual([]);
    expect(rule.target).toBe("creature");
    expect(rule.restore).not.toBe(rule.activity);
    expect(afterCastAction(rule, spent())).toBe("offer");
  });

  it("answers Enchantment and Illusion cast with a slot, and nothing else", () => {
    expect(afterCastAction(rule, spent({ school: "ill" }))).toBe("offer");
    expect(afterCastAction(rule, spent({ school: "evo" }))).toBe(null);
    expect(afterCastAction(rule, spent({ level: 0, slot: false, slotSpent: false }))).toBe(null);
    expect(afterCastAction(rule, spent({ slotSpent: false }))).toBe(null);
  });
});
