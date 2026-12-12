/**
 * Arcana Unleashed lot 9, sub-session 6b: a summon as the source of a rule (Soothing Familiar, Warlike Familiar, Elemental Familiar,
 * Vestige Power), the paid "would drop to 0" ward (Vestige Recovery), reducing one's own damage before it lands (Heat Tolerant). The
 * bricks they extend — wardsAtZero, aura, reactions, damage reduction — each with its non-regression case. Synthetic data.
 */
import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { MOMENTS, SELF_DAMAGE_WINDOWS } from "../module/scripts/core/engine/triggers.mjs";
import { actionSound } from "../module/scripts/core/table/action-feedback.mjs";
import {
  SUMMON_CARRIERS, summonAnswers, withinLeash, reduceParts, minDice, hurtsWith, holdAtZero, paidWard,
  validateReactor, validateCarriedAura, validateSummonZone, validateWardsAtZero, validateDamageTypes
} from "../module/scripts/core/summons/summon-source.mjs";

const facts = Object.fromEntries(["target.nearSelf", "target.isSelf", "source.nearSelf", "self.seesSource", "target.sizeAtMost"].map(k => [k, true]));
const v = entry => validateEntry(entry, { facts });
const ID = "6sSoAqztnXEkZfz5";

describe("which summons a rule names", () => {
  const familiar = { familiar: true, identifier: "find-familiar" };
  const vestige = { familiar: false, identifier: "vestige-companion" };
  it("familiar: only a summon whose item declares summon.familiar", () => {
    expect(summonAnswers("familiar", null, familiar)).toBe(true);
    expect(summonAnswers("familiar", null, vestige)).toBe(false);
  });
  it("summon: any summon, narrowed by summonedBy (one identifier or a list)", () => {
    expect(summonAnswers("summon", null, vestige)).toBe(true);
    expect(summonAnswers("summon", "vestige-companion", vestige)).toBe(true);
    expect(summonAnswers("summon", ["battle-familiar"], vestige)).toBe(false);
    expect(summonAnswers("summon", ["battle-familiar", "vestige-companion"], vestige)).toBe(true);
  });
  it("nothing for no summon or an unknown kind", () => {
    expect(summonAnswers("summon", null, null)).toBe(false);
    expect(summonAnswers("pet", null, familiar)).toBe(false);
    expect(SUMMON_CARRIERS).toEqual(["familiar", "summon"]);
  });
});

describe("within: the summon close enough to its summoner", () => {
  it("no limit: always", () => expect(withinLeash([], null)).toBe(true));
  it("a limit: one summoner token close enough", () => {
    expect(withinLeash([150, 100], 120)).toBe(true);
    expect(withinLeash([150], 120)).toBe(false);
    expect(withinLeash([120], 120)).toBe(true);
  });
  it("a limit and no summoner on the scene: never", () => expect(withinLeash([], 120)).toBe(false));
});

describe("Heat Tolerant: damage reduced by type before it lands", () => {
  const parts = [{ type: "fire", value: 5 }, { type: "slashing", value: 8 }, { type: "fire", value: 4 }];
  it("only the named types, in order, never below 0", () => {
    const { parts: out, reduced } = reduceParts(parts, ["fire"], 7);
    expect(out.map(p => p.value)).toEqual([0, 8, 2]);
    expect(reduced).toBe(7);
  });
  it("more reduction than damage: what there is", () => {
    expect(reduceParts(parts, ["fire"], 20).reduced).toBe(9);
  });
  it("no types: any damage; healing and temporary hit points never", () => {
    const { parts: out } = reduceParts([{ type: "healing", value: 5 }, { type: "cold", value: 3 }], null, 4);
    expect(out).toEqual([{ type: "healing", value: 5 }, { type: "cold", value: 0 }]);
  });
  it("leaves the original parts untouched", () => {
    reduceParts(parts, ["fire"], 3);
    expect(parts[0].value).toBe(5);
  });
  it("the window opens only for damage of those types", () => {
    expect(hurtsWith(parts, ["fire"])).toBe(true);
    expect(hurtsWith(parts, ["cold"])).toBe(false);
    expect(hurtsWith([{ type: "fire", value: 0 }], ["fire"])).toBe(false);
    expect(hurtsWith([{ type: "healing", value: 5 }], null)).toBe(false);
  });
});

describe("Soothing Familiar: healing dice treat 1 and 2 as 3", () => {
  it("min on every die, not on dice already modified", () => {
    expect(minDice("2d4 + 1d8r1 + 3", 3)).toBe("2d4min3 + 1d8r1 + 3");
    expect(minDice("1d8 + @mod", 3)).toBe("1d8min3 + @mod");
    expect(minDice("4", 3)).toBe("4");
  });
});

describe("Vestige Recovery: held at 1 while the summoner decides", () => {
  it("damage that would drop it: held, the rest kept for a refusal", () => {
    expect(holdAtZero({ hp: 10, through: 14 })).toEqual({ hold: true, rest: 5 });
    expect(holdAtZero({ hp: 10, through: 10 })).toEqual({ hold: true, rest: 1 });
  });
  it("not when it stays standing, is already down, or a decision is pending", () => {
    expect(holdAtZero({ hp: 10, through: 9 }).hold).toBe(false);
    expect(holdAtZero({ hp: 0, through: 5 }).hold).toBe(false);
    expect(holdAtZero({ hp: 10, through: 14, pending: true }).hold).toBe(false);
  });
  it("true stays Death Ward; the object is the paid ward", () => {
    expect(paidWard(true)).toBe(false);
    expect(paidWard({ activity: ID, for: "summon" })).toBe(true);
    expect(paidWard({ for: "summon" })).toBe(false);
  });
});

describe("schema", () => {
  it("wardsAtZero: true (non-regression) or the paid object", () => {
    expect(validateWardsAtZero(true, "w")).toEqual([]);
    expect(v({ wardsAtZero: true })).toEqual([]);
    expect(v({ wardsAtZero: { activity: ID, for: "summon", summonedBy: "vestige-companion", teleport: { distance: 30, units: "ft" } } })).toEqual([]);
    expect(v({ wardsAtZero: { activity: ID, for: "self" } })).toEqual([]);
    expect(validateWardsAtZero(false, "w")).toHaveLength(1);
    expect(validateWardsAtZero({ activity: "short", for: "pet", extra: 1 }, "w")).toHaveLength(3);
    expect(validateWardsAtZero({ activity: ID, for: "self", summonedBy: "x" }, "w")).toHaveLength(1);
    expect(validateWardsAtZero({ activity: ID, for: "summon", teleport: { distance: -5, units: "ft" } }, "w")).toHaveLength(1);
  });

  it("aura: unchanged without carrier (non-regression); carrier keys checked", () => {
    expect(v({ aura: { radius: 10, units: "ft", affects: "ally" } })).toEqual([]);
    expect(v({ aura: { carrier: "familiar", within: { distance: 120, units: "ft" }, radius: 5, units: "ft", affects: "ally", healingDiceMin: 3 } })).toEqual([]);
    expect(v({ aura: { carrier: "summon", summonedBy: "vestige-companion", radius: 30, units: "ft", affects: "summoner", copiesResistances: true } })).toEqual([]);
    expect(validateCarriedAura({ carrier: "pet" }, "a")).toHaveLength(1);
    expect(validateCarriedAura({ within: { distance: 5, units: "ft" } }, "a")).toHaveLength(1);
    expect(validateCarriedAura({ copiesResistances: true }, "a")).toHaveLength(1);
    expect(validateCarriedAura({ carrier: "familiar", healingDiceMin: 1 }, "a")).toHaveLength(1);
    expect(validateCarriedAura({ carrier: "familiar", within: { distance: 5, units: "yd" } }, "a")).toHaveLength(1);
  });

  it("summonZone: per activity id, carrier required, nothing invented", () => {
    expect(v({ summonZone: { t5cMcYfW4Cq6gy1N: { carrier: "familiar", within: { distance: 120, units: "ft" }, reaction: true } } })).toEqual([]);
    expect(validateSummonZone({}, "z")).toHaveLength(1);
    expect(validateSummonZone({ short: { carrier: "familiar" } }, "z")).toHaveLength(1);
    expect(validateSummonZone({ t5cMcYfW4Cq6gy1N: { carrier: "pet", reaction: 1, colour: "red" } }, "z")).toHaveLength(3);
  });

  it("reactor: a summon reacting with the item's 'use' activity", () => {
    const warlike = { on: "allyIsHit", reactor: "familiar", if: { "target.nearSelf": { distance: 5, units: "ft" }, "target.isSelf": false },
      do: [{ type: "use", activity: "65EGMTI3WhPdRg1M", target: "target" }, { type: "penalty", formula: "@prof" }] };
    expect(v({ triggers: [warlike] })).toEqual([]);
    expect(v({ triggers: [{ ...warlike, reactor: "summon", summonedBy: "battle-familiar" }] })).toEqual([]);
    expect(validateReactor({ reactor: "pet" }, "t", { reactionWindow: true })).toHaveLength(1);
    expect(validateReactor({ reactor: "familiar", via: "effect" }, "t", { reactionWindow: true })).toHaveLength(1);
    expect(validateReactor({ reactor: "familiar" }, "t", { reactionWindow: false })).toHaveLength(1);
    expect(validateReactor({ summonedBy: "x" }, "t", { reactionWindow: true })).toHaveLength(1);
  });

  it("takesDamage: reduce by a formula, with damage types; not elsewhere", () => {
    const heat = { on: "takesDamage", via: "effect", fromEffect: "RpGILXK4HSplSubE", damageTypes: ["fire"], do: [{ type: "reduce", formula: "1d4 + @details.level" }] };
    expect(v({ triggers: [heat] })).toEqual([]);
    expect(v({ triggers: [{ ...heat, damageTypes: ["plasma"] }] })).not.toEqual([]);
    expect(v({ triggers: [{ ...heat, on: "isHit" }] })).not.toEqual([]);
    expect(v({ triggers: [{ ...heat, do: [{ type: "reduce", formula: "" }] }] })).not.toEqual([]);
    expect(validateDamageTypes({ damageTypes: ["fire"] }, "t", { moments: ["isHit"], damageTypes: ["fire"] })).toHaveLength(1);
    expect(validateDamageTypes({}, "t", { moments: ["isHit"], damageTypes: ["fire"] })).toEqual([]);
  });

  it("reduce at isHit with a 'use' reaction is still valid (non-regression)", () => {
    expect(v({ triggers: [{ on: "isHit", do: [{ type: "use" }, { type: "reduce", bonus: "1d10" }] }] })).toEqual([]);
  });

  it("a formula reduce cannot be taken by a summon", () => {
    expect(v({ triggers: [{ on: "takesDamage", reactor: "familiar", do: [{ type: "reduce", formula: "1d4" }] }] })).not.toEqual([]);
  });
});

describe("moments and feedback", () => {
  it("takesDamage is a moment, the one self-damage window", () => {
    expect(Object.keys(MOMENTS)).toContain("takesDamage");
    expect(SELF_DAMAGE_WINDOWS).toEqual(["takesDamage"]);
  });
  it("a reduction and a ward each have a sound", () => {
    expect(actionSound("reduce", "success")).toBeTruthy();
    expect(actionSound("wardAtZero", "success")).toBeTruthy();
    expect(actionSound("wardAtZero", "failure")).toBeTruthy();
  });
});

describe("shipped entries", () => {
  it("Vestige Recovery, Vestige Power, Warlike, Soothing and Elemental Familiar, Geothermal Vent", () => {
    expect(CONTENT["vestige-recovery"].wardsAtZero).toEqual({ activity: ID, for: "summon", summonedBy: "vestige-companion", teleport: { distance: 30, units: "ft" } });
    expect(CONTENT["vestige-power"].aura).toMatchObject({ carrier: "summon", summonedBy: "vestige-companion", affects: "summoner", copiesResistances: true });
    expect(CONTENT["warlike-familiar"].triggers.map(t => [t.reactor, t.summonedBy ?? null])).toEqual([["familiar", null], ["summon", "battle-familiar"]]);
    expect(CONTENT["soothing-familiar"].aura).toMatchObject({ carrier: "familiar", within: { distance: 120, units: "ft" }, healingDiceMin: 3 });
    expect(CONTENT["elemental-familiar"].summonZone.t5cMcYfW4Cq6gy1N).toEqual({ carrier: "familiar", within: { distance: 120, units: "ft" }, reaction: true });
    expect(CONTENT["elemental-familiar"].effectsIf).toEqual({ "target.sizeAtMost": "med" });
    expect(CONTENT["geothermal-vent"].triggers[0]).toMatchObject({ on: "takesDamage", damageTypes: ["fire"] });
  });
  it("Death Ward keeps wardsAtZero: true", () => {
    const wards = Object.entries(CONTENT).filter(([, e]) => e.wardsAtZero === true).map(([k]) => k);
    expect(wards.length).toBeGreaterThan(0);
  });
});
