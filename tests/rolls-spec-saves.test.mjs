/**
 * Rolls spec (prive/specs/ROLLS.md), section 2 and 3: what the engine gives a saving throw it requests before the roll, read through
 * adapter/rolls/saves.mjs (`saveAdvantageAgainst`, `autoSaveAgainst`, `isMagical`). The item content (`contentOf`), the effect an
 * activity places (`effectOfProfile`), an effect's item (`originItemOf`), the creature type and "a spell cast from a sheet or a scroll"
 * (`isSpellCast`) are mocked: each item of the fixtures carries its own rule in `rule`, its spell nature in `spellCast`.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("../module/scripts/adapter/content/content.mjs", async orig => ({
  ...(await orig()),
  contentOf: item => ({ entry: item?.rule ?? null, identifier: item?.id ?? null }),
  identifierOf: item => ({ id: item?.id ?? null }),
  castItemOf: () => null
}));
vi.mock("../module/scripts/adapter/engine/usage.mjs", async orig => ({
  ...(await orig()),
  effectOfProfile: ref => ({ statuses: new Set(ref?.statuses ?? []) })
}));
vi.mock("../module/scripts/adapter/engine/facts.mjs", async orig => ({
  ...(await orig()),
  originItemOf: effect => effect?.item ?? null,
  creatureTypeOf: actor => actor?.creatureType ?? null
}));
vi.mock("../module/scripts/adapter/items/scrolls.mjs", async orig => ({
  ...(await orig()),
  isSpellCast: item => item?.spellCast === true
}));

const { saveAdvantageAgainst, autoSaveAgainst, isMagical } = await import("../module/scripts/adapter/rolls/saves.mjs");
const { SHIPPED } = await import("../module/scripts/content/index.mjs");

/** An activity: its item (a spell or a gear with properties), the statuses its effects place, the actor using it. */
const activity = ({ type="spell", magic=false, statuses=[], by=null }={}) => ({
  item: { type, system: { properties: new Set(magic ? ["mgc"] : []) } },
  effects: statuses.length ? [{ statuses }] : [],
  actor: by
});
/** A saver: its items and the effects it bears. */
const saver = ({ items=[], effects=[], flags={} }={}) => ({ items, effects, flags: { "dnd5e-combat": flags } });
const gear = (rule, { equipped=true, attunement="", attuned=false }={}) => ({ type: "equipment", rule, system: { equipped, attunement, attuned } });

describe("ROL-25 — Advantage from an item worn and attuned, or from an effect borne; not from the caster's own spell or scroll", () => {
  const cloak = { saveAdvantage: ["magic"] };

  it("an item worn and attuned that declares it: Advantage against a spell", () => {
    expect(saveAdvantageAgainst(saver({ items: [gear(cloak, { attunement: "required", attuned: true })] }), activity())).toBe(true);
  });

  it("the same item not worn, or worn without the attunement it requires: nothing", () => {
    expect(saveAdvantageAgainst(saver({ items: [gear(cloak, { equipped: false })] }), activity())).toBe(false);
    expect(saveAdvantageAgainst(saver({ items: [gear(cloak, { attunement: "required", attuned: false })] }), activity())).toBe(false);
  });

  it("an effect the creature bears that is marked for it (the Antidote drunk): Advantage against what places that condition", () => {
    expect(saveAdvantageAgainst(saver({ flags: { saveAdvantage: { poisoned: true } } }), activity({ type: "weapon", statuses: ["poisoned"] }))).toBe(true);
    expect(saveAdvantageAgainst(saver({ flags: { saveAdvantage: { poisoned: true } } }), activity({ type: "weapon", statuses: ["charmed"] }))).toBe(false);
  });

  it("the spell on the caster's own sheet, or a scroll it carries, gives nothing; the effect of that spell borne does", () => {
    const spell = { type: "spell", spellCast: true, rule: { saveAdvantage: ["poisoned"] } };
    const poison = activity({ type: "weapon", statuses: ["poisoned"] });
    expect(saveAdvantageAgainst(saver({ items: [spell] }), poison)).toBe(false);
    expect(saveAdvantageAgainst(saver({ items: [{ ...spell, type: "consumable" }] }), poison)).toBe(false);
    expect(saveAdvantageAgainst(saver({ effects: [{ disabled: false, item: spell }] }), poison)).toBe(true);
    expect(saveAdvantageAgainst(saver({ effects: [{ disabled: true, item: spell }] }), poison)).toBe(false);
  });
});

describe("ROL-26 — species traits give Advantage against the condition they name, on the saves the engine requests", () => {
  const trait = id => ({ type: "feat", rule: SHIPPED[id] });

  it("Fey Ancestry, Brave and Dwarven Resilience are shipped with their condition", () => {
    expect(SHIPPED["brave"].saveAdvantage).toEqual(["frightened"]);
    expect(SHIPPED["dwarven-resilience"].saveAdvantage).toEqual(["poisoned"]);
    expect(SHIPPED["fey-ancestry"].saveAdvantage).toContain("charmed");
  });

  it("each trait gives Advantage against an activity that places its condition", () => {
    expect(saveAdvantageAgainst(saver({ items: [trait("fey-ancestry")] }), activity({ type: "weapon", statuses: ["charmed"] }))).toBe(true);
    expect(saveAdvantageAgainst(saver({ items: [trait("brave")] }), activity({ type: "weapon", statuses: ["frightened"] }))).toBe(true);
    expect(saveAdvantageAgainst(saver({ items: [trait("dwarven-resilience")] }), activity({ type: "weapon", statuses: ["poisoned"] }))).toBe(true);
  });

  it("opposite: not against another condition, nor an activity that places none", () => {
    expect(saveAdvantageAgainst(saver({ items: [trait("brave")] }), activity({ type: "weapon", statuses: ["charmed"] }))).toBe(false);
    expect(saveAdvantageAgainst(saver({ items: [trait("dwarven-resilience")] }), activity({ type: "weapon" }))).toBe(false);
  });
});

describe("ROL-27 — Magic Resistance: a spell or a magic item is magical, a plain weapon is not", () => {
  it("a spell and an item with the Magical property are magical; a plain weapon is not", () => {
    expect(isMagical(activity())).toBe(true);
    expect(isMagical(activity({ type: "weapon", magic: true }))).toBe(true);
    expect(isMagical(activity({ type: "weapon" }))).toBe(false);
  });

  it("Magic Resistance: Advantage against a magic item's save, none against a plain weapon's", () => {
    const resistant = saver({ items: [{ type: "feat", rule: { saveAdvantage: ["magic"] } }] });
    expect(saveAdvantageAgainst(resistant, activity({ type: "weapon", magic: true }))).toBe(true);
    expect(saveAdvantageAgainst(resistant, activity({ type: "weapon" }))).toBe(false);
  });
});

describe("ROL-31 — Protection from Evil and Good: Advantage on a new save against Charmed or Frightened from the types it names", () => {
  const spell = { type: "spell", spellCast: true, rule: SHIPPED["protection-from-evil-and-good"] };
  const warded = saver({ effects: [{ disabled: false, item: spell }] });

  it("a fiend's activity that places Charmed: Advantage", () => {
    expect(saveAdvantageAgainst(warded, activity({ type: "weapon", statuses: ["charmed"], by: { creatureType: "fiend" } }))).toBe(true);
    expect(saveAdvantageAgainst(warded, activity({ type: "weapon", statuses: ["frightened"], by: { creatureType: "undead" } }))).toBe(true);
  });

  it("opposite: a Humanoid's, or a fiend's that places another condition, or no ward: nothing", () => {
    expect(saveAdvantageAgainst(warded, activity({ type: "weapon", statuses: ["charmed"], by: { creatureType: "humanoid" } }))).toBe(false);
    expect(saveAdvantageAgainst(warded, activity({ type: "weapon", statuses: ["poisoned"], by: { creatureType: "fiend" } }))).toBe(false);
    expect(saveAdvantageAgainst(saver(), activity({ type: "weapon", statuses: ["charmed"], by: { creatureType: "fiend" } }))).toBe(false);
  });
});

describe("ROL-34 — Shatter: Disadvantage for a Construct only", () => {
  it("Shatter is shipped with Constructs only", () => {
    expect(SHIPPED["shatter"].saveDisadvantageFor).toEqual(["construct"]);
  });
});

describe("ROL-47 — Greater Magic Resistance succeeds on saves against spells without rolling", () => {
  const rakshasa = saver({ items: [{ type: "feat", id: "greater-magic-resistance", rule: SHIPPED["greater-magic-resistance"] }] });

  it("against a spell: an automatic success, named by its trait", () => {
    expect(autoSaveAgainst(rakshasa, activity())).toBe("greater-magic-resistance");
  });

  it("opposite: a plain weapon's save is rolled; a creature without the trait rolls", () => {
    expect(autoSaveAgainst(rakshasa, activity({ type: "weapon" }))).toBe(null);
    expect(autoSaveAgainst(saver(), activity())).toBe(null);
  });
});
