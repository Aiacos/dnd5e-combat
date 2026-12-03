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
