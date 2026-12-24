import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { shortRestRegains } from "../module/scripts/core/characters/rest-regain.mjs";

// Lot F1 (Heroes of Faerun subclass features): the declarations and data fixes, in synthetic data shaped like the installed module's items.
const F1 = ["group-recovery", "shared-resilience", "elemental-rebuke", "strike-fear", "frigid-explorer", "fortifying-soul",
  "chilling-retribution", "dread-allegiance", "dread-incarnate"];

describe("Heroes of Faerun F1: declarations", () => {
  it("every entry reaches the shipped content (its validity is checked by content.test.mjs with the real facts)", () => {
    for ( const id of F1 ) {
      expect(CONTENT[id], id).toBeTruthy();
    }
  });

  it("Team Tactics: the effect of Group Recovery ends at the start of the Fighter's turn", () => {
    expect(CONTENT["group-recovery"].effectEnds).toEqual({ RiUrP3pEtoMXss7j: "casterTurnStart" });
  });

  it("Shared Resilience: a paid reroll of an ally's save within 60 feet, with the Fighter's level", () => {
    expect(CONTENT["inspiring-commander"]).toEqual({ grantsConditionImmunities: ["charmed", "frightened"] });
    expect(CONTENT["shared-resilience"].rollBonus).toMatchObject({ activity: "odvr99wLYvE8pPWI", on: ["save", "concentration"],
      reroll: { bonus: "@classes.fighter.levels" }, others: { range: 60, units: "ft", allies: true } });
  });

  it("Elemental Rebuke and Chilling Retribution answer a hit with their activity, aimed at the attacker", () => {
    expect(CONTENT["elemental-rebuke"].triggers[0]).toMatchObject({ on: "isHit", do: [{ type: "use", activity: "ohQMuz3UieZNqcFZ", target: "source" }, { type: "halve" }] });
    expect(CONTENT["chilling-retribution"].triggers[0]).toMatchObject({ on: "isHit", do: [{ type: "use", activity: "Xvc96fzCV7ayzHfE", target: "source" }] });
  });

  it("Strike Fear: Terrify costs one die, Advantage while Frightened by it, the save repeated at the end of turns", () => {
    const entry = CONTENT["strike-fear"];
    expect(entry.cunningStrikes.terrify).toEqual({ cost: 1, activity: "p0Sf2KiK0hWXSc6x" });
    expect(entry.triggers.map(t => t.on)).toEqual(["preAttackRoll", "endOfTurn"]);
  });

  it("Frigid Explorer: cold only, weapons, Ranger spells and two named features; the bonus once per turn for each target", () => {
    const entry = CONTENT["frigid-explorer"];
    expect(entry.ignoresResistance.types).toEqual(["cold"]);
    expect(JSON.stringify(entry.ignoresResistance.if)).toContain("frozen-haunt");
    expect(entry.triggers[0]).toMatchObject({ on: "preDamageRoll", oncePerTurn: "target" });
    expect(entry.triggers[0].do[0].damageType).toBe("cold");
  });

  it("Dread Incarnate: Cutthroat gives back one use of Bloodthirst", () => {
    expect(shortRestRegains([CONTENT["dread-incarnate"].regainOnShortRest]).get("bloodthirst")).toBe(1);
  });
});

describe("Heroes of Faerun F1: data fixes", () => {
  it("Dread Incarnate: Cutthroat leaves the Short Rest card (the engine gives the use back); a hand-made value stays", () => {
    const fixes = CONTENT["dread-incarnate"].dataFixes;
    const source = { system: { activities: { K5cIOD8LxWHH97rh: { activation: { type: "shortRest" } } } } };
    expect(planIsEmpty(dataFixPlan(source, fixes))).toBe(false);
    const done = withDataFixes(source, fixes).data;
    expect(done.system.activities.K5cIOD8LxWHH97rh.activation.type).toBe("");
    expect(planIsEmpty(dataFixPlan(done, fixes))).toBe(true);
    const byHand = { system: { activities: { K5cIOD8LxWHH97rh: { activation: { type: "action" } } } } };
    expect(planIsEmpty(dataFixPlan(byHand, fixes))).toBe(true);
  });

  const RESISTANCES = ["9r6LpubOo34JQvlP", "gpJcAeXbV5HwFfzu", "yVT0Gga2LnQAGJLc"];
  it("Dread Allegiance: the three Resistance effects are enabled; one enabled by hand stays, nothing else is touched", () => {
    const fixes = CONTENT["dread-allegiance"].dataFixes;
    const source = { effects: RESISTANCES.map(_id => ({ _id, disabled: true })).concat({ _id: "otherEffect00000", disabled: true }) };
    const plan = dataFixPlan(source, fixes);
    expect(plan.effects).toHaveLength(3);
    expect(plan.effects.every(e => e.disabled === false)).toBe(true);
    const done = withDataFixes(source, fixes).data;
    expect(planIsEmpty(dataFixPlan(done, fixes))).toBe(true);
    expect(done.effects.find(e => e._id === "otherEffect00000").disabled).toBe(true);
    expect(planIsEmpty(dataFixPlan({ effects: RESISTANCES.map(_id => ({ _id, disabled: false })) }, fixes))).toBe(true);
  });

  it("Fortifying Soul: the empty effect gets the mark of Advantage against Frightened; a hand-made list stays", () => {
    const fixes = CONTENT["fortifying-soul"].dataFixes;
    const plan = dataFixPlan({ effects: [{ _id: "yOsSorHfe1rU5lnT", system: { changes: [] } }] }, fixes);
    expect(plan.effects).toHaveLength(1);
    expect(plan.effects[0]["system.changes"]).toHaveLength(1);
    expect(plan.effects[0]["system.changes"][0]).toMatchObject({ key: "flags.dnd5e-combat.saveAdvantage.frightened", type: "override", value: true });
    const done = withDataFixes({ effects: [{ _id: "yOsSorHfe1rU5lnT", system: { changes: [] } }] }, fixes).data;
    expect(planIsEmpty(dataFixPlan(done, fixes))).toBe(true);
    const byHand = { effects: [{ _id: "yOsSorHfe1rU5lnT", system: { changes: [{ _id: "x", key: "system.attributes.ac.bonus", type: "add", value: "1" }] } }] };
    expect(planIsEmpty(dataFixPlan(byHand, fixes))).toBe(true);
  });
});
