import { describe, it, expect } from "vitest";
import { validateEntry, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";
import { ammunitionHitTargets, validateAmmunitionHit } from "../module/scripts/core/attack/ammunition-hit.mjs";
import { validateSpellComponents, componentRuleCovers, waivedComponents, castsAtWill, noComponentLeft } from "../module/scripts/core/spells/components.mjs";

const ACT = "RzZlVb6EX2tbSZsN";
const ADV = "dmBX0iiHGU3WSvLT";

describe("hitRider (Arcana lot 6): ammunition, a shared once-per-turn mark", () => {
  it("ammunition: true, and oncePerTurn as a shared key", () => {
    expect(validateEntry({ hitRider: { pays: "arcane-shot", save: ACT, ammunition: true, oncePerTurn: "arcane-shot" } })).toEqual([]);
    expect(validateEntry({ hitRider: { save: ACT, ammunition: "yes" } }).join()).toMatch(/hitRider/);
    expect(validateEntry({ hitRider: { save: ACT, oncePerTurn: "" } }).join()).toMatch(/hitRider/);
  });

  it("non-regression: oncePerTurn: true, and perTurn with it, as before", () => {
    expect(validateEntry({ hitRider: { save: ACT, oncePerTurn: true } })).toEqual([]);
    expect(validateEntry({ hitRider: { save: ACT, oncePerTurn: true, perTurn: { count: 2, while: "x" } } })).toEqual([]);
    expect(validateEntry({ hitRider: { save: ACT, perTurn: { count: 2, while: "x" } } }).join()).toMatch(/hitRider/);
  });
});

describe("ammunitionHit (Arcana lot 6, N1)", () => {
  it("validation", () => {
    expect(ENTRY_KEYS).toContain("ammunitionHit");
    expect(validateAmmunitionHit({ activity: ACT })).toEqual([]);
    expect(validateAmmunitionHit({ activity: ACT, wounds: true })).toEqual([]);
    expect(validateAmmunitionHit({ activity: "short" })).toHaveLength(1);
    expect(validateAmmunitionHit({ activity: ACT, wounds: false })).toHaveLength(1);
    expect(validateAmmunitionHit({ activity: ACT, extra: 1 })).toHaveLength(1);
    expect(validateEntry({ ammunitionHit: { activity: ACT, wounds: true } })).toEqual([]);
  });

  const targets = [
    { token: "A", hit: true, damage: { applied: 5 } },
    { token: "B", hit: true, damage: { applied: 0 } },
    { token: "C", hit: false },
    { token: "D", hit: true }
  ];

  it("the creatures hit; with wounds, only those that took damage", () => {
    expect(ammunitionHitTargets({ activity: ACT }, targets)).toEqual(["A", "B", "D"]);
    expect(ammunitionHitTargets({ activity: ACT, wounds: true }, targets)).toEqual(["A"]);
    expect(ammunitionHitTargets(null, targets)).toEqual([]);
  });
});

describe("spellComponents (Arcana lot 6, F10)", () => {
  it("validation", () => {
    expect(ENTRY_KEYS).toContain("spellComponents");
    expect(validateSpellComponents({ waive: ["vocal", "somatic", "material"], school: "enc", slot: true })).toEqual([]);
    expect(validateSpellComponents({ waive: ["somatic"], slot: true })).toEqual([]);
    expect(validateSpellComponents({ waive: ["vocal", "somatic", "material"], granted: ADV, atWill: true, costly: true })).toEqual([]);
    expect(validateSpellComponents([{ waive: ["vocal"] }, { waive: ["somatic"], school: ["enc", "ill"] }])).toEqual([]);
    expect(validateSpellComponents({ waive: [] })).toHaveLength(1);
    expect(validateSpellComponents({ waive: ["focus"] })).toHaveLength(1);
    expect(validateSpellComponents({ waive: ["vocal"], school: "fire" })).toHaveLength(1);
    expect(validateSpellComponents({ waive: ["vocal"], atWill: true })).toHaveLength(1);
    expect(validateSpellComponents({ waive: ["vocal"], granted: ADV, atWill: true, slot: true })).toHaveLength(1);
    expect(validateSpellComponents({ waive: ["vocal"], costly: true })).toHaveLength(1);
    expect(validateEntry({ spellComponents: { waive: ["somatic"], slot: true } })).toEqual([]);
  });

  const adept = { waive: ["vocal", "somatic", "material"], school: "enc", slot: true, itemId: "feat" };
  const trophy = { waive: ["somatic"], slot: true, itemId: "trophy" };
  const rote = { waive: ["vocal", "somatic", "material"], granted: ADV, atWill: true, costly: true, itemId: "mastery" };

  it("school and slot: a slot spell of the school", () => {
    expect(componentRuleCovers(adept, { school: "enc", slot: true })).toBe(true);
    expect(componentRuleCovers(adept, { school: "enc", slot: false })).toBe(false);
    expect(componentRuleCovers(adept, { school: "evo", slot: true })).toBe(false);
    expect([...waivedComponents([adept, trophy], { school: "evo", slot: true })]).toEqual(["somatic"]);
  });

  it("granted: only the spell the item granted through that advancement", () => {
    expect(componentRuleCovers(rote, { school: "evo", origin: `mastery.${ADV}` })).toBe(true);
    expect(componentRuleCovers(rote, { school: "evo", origin: `other.${ADV}` })).toBe(false);
    expect(componentRuleCovers(rote, { school: "evo", origin: null })).toBe(false);
    expect(castsAtWill([rote], { origin: `mastery.${ADV}`, slot: true })).toBe(true);
    expect(castsAtWill([rote], { origin: `mastery.${ADV}`, slot: false })).toBe(true);
    expect(castsAtWill([adept, trophy], { school: "enc", slot: true })).toBe(false);
  });

  it("a costly or consumed Material component is waived only by a rule with costly", () => {
    expect([...waivedComponents([adept], { school: "enc", slot: true, costlyMaterial: true })]).toEqual(["vocal", "somatic"]);
    expect([...waivedComponents([rote], { origin: `mastery.${ADV}`, costlyMaterial: true })]).toEqual(["vocal", "somatic", "material"]);
  });

  it("nothing left: imperceptible (no Counterspell); something left: perceived", () => {
    const all = new Set(["vocal", "somatic", "material"]);
    expect(noComponentLeft(["vocal", "somatic"], all)).toBe(true);
    expect(noComponentLeft(["vocal", "somatic", "material"], new Set(["vocal", "somatic"]))).toBe(false);
    expect(noComponentLeft(["vocal", "somatic"], new Set(["somatic"]))).toBe(false);
  });

  it("non-regression: no rule, nothing waived, nothing cast at will, every cast perceived", () => {
    expect(waivedComponents([], { school: "enc", slot: true }).size).toBe(0);
    expect(waivedComponents(undefined, { school: "enc", slot: true }).size).toBe(0);
    expect(castsAtWill([], { origin: `mastery.${ADV}` })).toBe(false);
    expect(noComponentLeft(["vocal"], new Set())).toBe(false);
    expect(noComponentLeft([], new Set())).toBe(false);
  });
});
