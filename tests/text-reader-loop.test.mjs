import { describe, it, expect } from "vitest";
import { readText } from "../module/scripts/core/spell-text.mjs";

/**
 * The text reader's fix loop, family by family (journal §609 onwards). Every text here is INVENTED: it imitates the wording of a
 * printed spell (2014 or 2024), never the words of a book.
 */
const HEAD = ["Gloom Snare", "2nd-level enchantment", "Casting Time: 1 action", "Range: 60 feet", "Components: V, S", "Duration: 1 minute"].join("\n");
const read = body => readText({ text: `${HEAD}\n${body}`, language: "fr" });
const statuses = r => r.mechanics.filter(m => m.kind === "outcomeStatus").map(m => `${m.values.status}:${m.values.on}:${m.confidence}`);

describe("family 1: conditions said outside « On a failed save, … has the X condition »", () => {
  it("reads the 2014 « If it fails the saving throw, it is charmed »", () => {
    expect(statuses(read("A creature you can see makes a Wisdom saving throw. If it fails the saving throw, it is charmed by you for the duration."))).toEqual(["charmed:failedSave:exact"]);
  });
  it("reads a condition after damage and « and it is »", () => {
    expect(statuses(read("Each creature in a 10-foot cube makes a Constitution saving throw. On a failed save, a creature takes 2d6 cold damage, and it is blinded until the end of your next turn."))).toEqual(["blinded:failedSave:exact"]);
  });
  it("reads « On a failure » and « knocked prone »", () => {
    expect(statuses(read("The target makes a Strength saving throw. On a failure, it is knocked prone."))).toEqual(["prone:failedSave:exact"]);
  });
  it("reads « must succeed … or take X damage and have the Y condition »", () => {
    expect(statuses(read("The target must succeed on a Wisdom saving throw or take 3d8 psychic damage and have the Frightened condition."))).toEqual(["frightened:failedSave:exact"]);
  });
  it("reads « Failed Save: » headings and « Unless the save succeeds »", () => {
    expect(statuses(read("The target makes a Constitution saving throw. Failed Save: The target has the Restrained condition."))).toEqual(["restrained:failedSave:exact"]);
    expect(statuses(read("The target makes a Wisdom saving throw. Unless the save succeeds, the target is deafened for 1 minute."))).toEqual(["deafened:failedSave:exact"]);
  });
  it("proposes a condition said alone after the save sentence as a guess (unticked)", () => {
    expect(statuses(read("The target makes a Dexterity saving throw. On a failed save, it takes 2d8 force damage. The target also has the Prone condition."))).toEqual(["prone:failedSave:guess"]);
  });
  it("leaves a count of failed saves and a second save to the repeated-save reader", () => {
    expect(statuses(read("The target makes a Wisdom saving throw. If it fails its saves three times, it is petrified."))).toEqual([]);
    expect(statuses(read("A creature makes a Wisdom saving throw. If the target fails the second save, it is unconscious."))).toEqual([]);
  });
  it("does not read a condition with no save before it", () => {
    expect(statuses(read("You touch a willing creature. The target has the Invisible condition until the spell ends."))).toEqual([]);
  });
});

const SELF = HEAD.replace("Range: 60 feet", "Range: Self");
const effects = body => readText({ text: `${SELF}\n${body}`, language: "en" }).mechanics
  .filter(m => m.kind === "activeEffect").map(m => [m.values, m.confidence]);

describe("family 2: buffs read with values a dnd5e effect can be built from", () => {
  it("reads damage Resistance with its types", () => {
    expect(effects("You have Resistance to Fire and Cold damage until the spell ends.")).toEqual([[{ what: "resistance", types: ["fire", "cold"] }, "exact"]]);
  });
  it("reads an AC bonus, a minimum AC and a Speed increase", () => {
    expect(effects("It gains a +2 bonus to AC, and its Speed increases by 10 feet.")).toEqual([
      [{ what: "ac", bonus: 2 }, "exact"], [{ what: "speed", movement: "walk", op: "add", value: 10 }, "exact"]]);
    expect(effects("Your AC can't be less than 16.")).toEqual([[{ what: "acMin", value: 16 }, "exact"]]);
  });
  it("reads a Fly Speed, Advantage on listed saves and Temporary Hit Points", () => {
    expect(effects("You gain a flying speed of 40 feet.")).toEqual([[{ what: "speed", movement: "fly", op: "upgrade", value: 40 }, "exact"]]);
    expect(effects("You have Advantage on Wisdom saving throws.")).toEqual([[{ what: "saveMode", abilities: ["wis"], mode: 1 }, "exact"]]);
    expect(effects("You gain 8 Temporary Hit Points.")).toEqual([[{ what: "tempHp", formula: "8" }, "exact"]]);
  });
  it("keeps a conditional buff or an option as a guess", () => {
    expect(effects("While you stand in shadow, you have Resistance to Necrotic damage.")).toEqual([[{ what: "resistance", types: ["necrotic"] }, "guess"]]);
    expect(effects("You have Advantage on saving throws to avoid the Charmed condition.")).toEqual([]);
  });
});

const SAVE = "The target makes a Wisdom saving throw.";
const rules = (body, head = HEAD) => readText({ text: `${head}\n${body}`, language: "en" }).mechanics
  .filter(m => ["repeatSave", "attackModifier", "saveAdvantage", "actionEnds"].includes(m.kind))
  .map(m => `${m.kind}:${m.recipe ?? "-"}:${m.confidence}${m.covered ? ":covered" : ""}`);

describe("family 3: repeated saves, Advantage on attacks and saves, escapes", () => {
  it("reads a repeated save said in any order, with a described subject", () => {
    expect(rules(`${SAVE} On a failed save, it has the Stunned condition. A stunned target can make a Wisdom saving throw at the end of each of its turns, ending the effect on itself on a success.`))
      .toEqual(["repeatSave:repeatSave:exact"]);
    expect(rules(`${SAVE} At the start of each of its turns, the Restrained target repeats the save, ending the spell on itself on a success.`)).toEqual(["repeatSave:repeatSave:exact"]);
    expect(rules(`${SAVE} Each time the target takes damage, it can repeat the saving throw, ending the effect on itself on a success.`)).toEqual(["repeatSave:repeatSave:exact"]);
  });
  it("keeps a repeated save a guess when a success may not end it, and never reads the caster's turns", () => {
    expect(rules(`${SAVE} A Restrained target makes another Constitution saving throw at the end of each of its turns.`)).toEqual(["repeatSave:repeatSave:guess"]);
    expect(rules(`${SAVE} If a frightened creature ends its turn where it can't see you, it can repeat the saving throw, ending the effect on itself on a success.`)).toEqual(["repeatSave:repeatSave:guess"]);
    expect(rules("At the end of each of your turns, each creature in the area makes a Dexterity saving throw.")).toEqual([]);
  });
  it("reads Advantage against the bearer of the item's effect, with its side and the attacker's sight", () => {
    const r = readText({ text: `${HEAD}\n${SAVE} On a failed save, the target glows. Attack rolls against the target have Advantage if the attacker can see it.`, language: "en" });
    const m = r.mechanics.find(x => x.kind === "attackModifier");
    expect([m.recipe, m.confidence, m.recipeValues]).toEqual(["bearerAttackModifier", "exact", { mode: "advantage", side: "againstBearer", condition: [{ fact: "source.seesTarget" }] }]);
    expect(rules("For the duration, any creature has Disadvantage on attack rolls against you.", SELF)).toEqual(["attackModifier:bearerAttackModifier:exact"]);
    expect(rules(`${SAVE} On a failed save, the target has Disadvantage on attack rolls for the duration.`)).toEqual(["attackModifier:bearerAttackModifier:exact"]);
  });
  it("keeps a narrowed attack modifier a guess (a choice of creatures, an aura, concentration)", () => {
    expect(rules("For the duration, creatures of your choice have Disadvantage on attack rolls against you.", SELF)).toEqual(["attackModifier:bearerAttackModifier:guess"]);
    expect(rules("While in the aura, creatures have Disadvantage on attack rolls against them.", SELF)).toEqual(["attackModifier:bearerAttackModifier:guess"]);
    // Under concentration, the caster's concentration effect comes from the same item: the engine would apply the rule to the caster too.
    expect(rules(`${SAVE} On a failed save, the target glows. Attack rolls against the target have Advantage.`, HEAD.replace("Duration: 1 minute", "Duration: Concentration, up to 1 minute")))
      .toEqual(["attackModifier:bearerAttackModifier:guess"]);
  });
  it("reads a feature's Advantage on saves against conditions or magic; a spell's is a guess", () => {
    expect(rules("You have Advantage on saving throws against being Charmed or Frightened.", "Iron Mind\nFeat")).toEqual(["saveAdvantage:saveAdvantage:exact"]);
    expect(rules("You have Advantage on saving throws against spells and other magical effects.", "Spell Guard\nFeat")).toEqual(["saveAdvantage:saveAdvantage:exact"]);
    expect(rules("For the duration, you have Advantage on saving throws against being Frightened.", SELF)).toEqual(["saveAdvantage:saveAdvantage:guess"]);
  });
  it("reads an escape by an action, for the condition the spell applies; the engine already plays a written escape from Restrained", () => {
    expect(rules(`${SAVE} On a failed save, it has the Restrained condition. A Restrained creature can take an action to make a Strength (Athletics) check against your spell save DC, ending the condition on itself on a success.`))
      .toEqual(["actionEnds:actionEnds:exact:covered"]);
    expect(rules(`${SAVE} On a failed save, it has the Grappled condition. The Grappled target can use its action to make an Acrobatics check against your spell save DC.`)).toEqual(["actionEnds:actionEnds:exact"]);
    expect(rules(`${SAVE} On a failed save, it has the Restrained condition. The target or a creature within reach of it can take an action to make a Strength (Athletics) check against your spell save DC.`))
      .toEqual(["actionEnds:actionEnds:guess:covered"]);
    expect(rules(`${SAVE} On a failed save, it has the Paralyzed condition. The target can use its action to make a Strength (Athletics) check against your spell save DC, ending the effect on itself on a success.`))
      .toEqual(["actionEnds:actionEnds:exact"]);
  });
});
