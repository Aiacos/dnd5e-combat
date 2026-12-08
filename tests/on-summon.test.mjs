import { describe, it, expect } from "vitest";
import { validateOnSummon, onSummonRules, summonMatches } from "../module/scripts/core/summons/on-summon.mjs";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { atSummonLevel, parseMultiattack } from "../module/scripts/core/monsters/multiattack.mjs";

const ACT = "DtYfx2U0H0qg3kz1";
/** A summon as the adapter describes it: a 3rd-level Conjuration spell cast with a slot. */
const summon = (more={}) => ({ isSpell: true, school: "con", level: 3, slot: true, castTime: "action", does: ["summon"], ownTurn: true, ...more });

describe("onSummon: validation", () => {
  it("is an entry key, validated by validateEntry", () => {
    expect(ENTRY_KEYS).toContain("onSummon");
    expect(validateEntry({ onSummon: { activity: ACT, school: "con", slot: true, minLevel: 2 } })).toEqual([]);
    expect(validateEntry({ onSummon: { activity: ACT, school: "nope" } })[0]).toMatch(/onSummon\.school/);
  });

  it("needs an activity; refuses unknown keys and wrong values", () => {
    expect(validateOnSummon({ school: "con" }).join()).toMatch(/onSummon\.activity/);
    const errors = validateOnSummon([{ activity: ACT, ask: false, slot: false, minLevel: 0 }]).join("\n");
    for ( const key of ["ask", "slot", "minLevel"] ) expect(errors).toContain(`onSummon[0].${key}`);
    expect(validateOnSummon("x")[0]).toMatch(/a rule/);
  });

  it("onSummonRules: always a list", () => {
    expect(onSummonRules(undefined)).toEqual([]);
    expect(onSummonRules({ activity: ACT })).toHaveLength(1);
  });
});

describe("onSummon: which summons count", () => {
  it("school, slot and level of the summoning spell", () => {
    expect(summonMatches({ activity: ACT }, summon({ school: "nec" }))).toBe(true);
    expect(summonMatches({ activity: ACT, school: "con" }, summon({ school: "nec" }))).toBe(false);
    expect(summonMatches({ activity: ACT, slot: true }, summon({ slot: false }))).toBe(false);
    expect(summonMatches({ activity: ACT, minLevel: 4 }, summon())).toBe(false);
    expect(summonMatches({ activity: ACT, minLevel: 4 }, summon({ level: 5 }))).toBe(true);
  });

  it("a summon that is not a spell's never counts; nor a rule without activity", () => {
    expect(summonMatches({ activity: ACT }, null)).toBe(false);
    expect(summonMatches({ school: "con" }, summon())).toBe(false);
  });
});

describe("endsWhen.tempHpGone", () => {
  it("is a known ending, true or absent", () => {
    expect(validateEntry({ endsWhen: { tempHpGone: true } })).toEqual([]);
    expect(validateEntry({ endsWhen: { tempHpGone: "yes" } }).join()).toMatch(/tempHpGone/);
  });
});

describe("number of attacks by summon level (atSummonLevel)", () => {
  const half = `<p>The spirit makes a number of [[/item Rend]] attacks equal to half the spell's level (round down; [[floor(@flags.dnd5e.summon.level / 2)]]).</p>`;
  const halfPlain = "<p>It makes a number of attacks equal to half the spell's level (round down).</p>";
  const tiers = "<p>It makes 3 attacks when summoned with a 6th- or 7th-level spell slot, or 4 attacks when summoned with an 8th- or 9th-level spell slot.</p>";

  it("half the spell's level, with an item reference: rounded down, at least 1", () => {
    expect(parseMultiattack(half, { summonLevel: 5 }).options).toEqual([[{ n: 2, refs: ["name:rend"] }]]);
    expect(parseMultiattack(half, { summonLevel: 3 }).options).toEqual([[{ n: 1, refs: ["name:rend"] }]]);
  });

  it("half the spell's level, any attack", () => {
    expect(parseMultiattack(halfPlain, { summonLevel: 4 }).options).toEqual([[{ n: 2, refs: ["kind:attack"] }]]);
  });

  it("#348: the PHB 2024 wording, \"this spell’s level\" with a typographic apostrophe", () => {
    // Summon Aberration (Aberrant Spirit) and the other PHB summons: no item reference, "this", U+2019.
    const aberrant = "<p>The spirit makes a number of attacks equal to half this spell’s level (round down).</p>";
    expect(parseMultiattack(aberrant, { summonLevel: 4 }).options).toEqual([[{ n: 2, refs: ["kind:attack"] }]]);
    expect(parseMultiattack(aberrant, { summonLevel: 7 }).options).toEqual([[{ n: 3, refs: ["kind:attack"] }]]);
    // Summon Construct / Elemental (Slam), Summon Insect ("The insect").
    const slam = "<p>The spirit makes a number of [[/item Slam]] attacks equal to half this spell’s level (round down).</p>";
    expect(parseMultiattack(slam, { summonLevel: 6 }).options).toEqual([[{ n: 3, refs: ["name:slam"] }]]);
    const insect = "<p>The insect makes a number of attacks equal to half this spell&rsquo;s level (round down).</p>";
    expect(parseMultiattack(insect, { summonLevel: 5 }).options).toEqual([[{ n: 2, refs: ["kind:attack"] }]]);
    // Summon Dragon: "the spell’s level", the typographic apostrophe alone was enough to miss it.
    const draconic = "<p>The spirit makes a number of [[/item Rend]] attacks equal to half the spell’s level (round down), and it uses [[/item Breath Weapon]].</p>";
    expect(parseMultiattack(draconic, { summonLevel: 5 }).options[0][0]).toEqual({ n: 2, refs: ["name:rend"] });
  });

  it("counts by slot tiers: the tier of that level", () => {
    expect(parseMultiattack(tiers, { summonLevel: 6 }).options).toEqual([[{ n: 3, refs: ["kind:attack"] }]]);
    expect(parseMultiattack(tiers, { summonLevel: 7 }).options).toEqual([[{ n: 3, refs: ["kind:attack"] }]]);
    expect(parseMultiattack(tiers, { summonLevel: 9 }).options).toEqual([[{ n: 4, refs: ["kind:attack"] }]]);
  });

  it("without a summon level the text is left as is", () => {
    expect(atSummonLevel(half, null)).toBe(half);
    expect(parseMultiattack(half)).toBeNull();
  });
});
