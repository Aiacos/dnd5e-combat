import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { TASHAS } from "../module/scripts/content/tashas.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

/** Data of the module as it ships (dnd-tashas-cauldron 4.0.0; Summon Undead and Tasha's Otherworldly Guise are right since 4.1.1), reduced to the fields the fixes read. */
const spell = (duration = {}) => ({ system: { properties: ["vocal", "somatic", "material"], duration } });
const charged = recovery => ({ system: { uses: { max: "3", recovery: [recovery] } } });
const cast = override => ({ spell: { challenge: { attack: null, save: null, override } } });
const DEMONOMICON = ["GnZ4T0k0U1ZsdSUB", "c2xNnWOnzi6EY9bg", "bqFmTlXGyO0D9DgX", "nio6lUMR0AmPh2il", "qObf2poBoLV5wxvB",
  "21JKQSToH8cPy7jV"];
const AT_WILL = "WZKWEXqZd2n1GnEF";

describe("Tasha's module: data fixes", () => {
  it("every list of fixes is valid, and reaches the shipped content", () => {
    const fixed = Object.entries(TASHAS).filter(([, entry]) => entry.dataFixes);
    expect(fixed.length).toBe(7);
    for ( const [id, entry] of fixed ) {
      expect(validateDataFixes(entry.dataFixes), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
  });

  it("an entry the engine already had keeps its other keys", () => {
    expect(CONTENT["demonomicon-of-iggwilv"].maxSpellDamageVs).toEqual(["fiend"]);
  });

  it("Dream of the Blue Veil lasts 6 hours", () => {
    const fixes = CONTENT["dream-of-the-blue-veil"].dataFixes;
    expect(dataFixPlan(spell({ value: "10", units: "hour" }), fixes).item).toEqual({ "system.duration.value": "6" });
    expect(planIsEmpty(dataFixPlan(spell({ value: "6", units: "hour" }), fixes))).toBe(true);
  });

  it("charges come back at dawn, in the same amount", () => {
    const cases = { "atlas-of-endless-horizons": { type: "formula", formula: "1d3" },
      "baba-yagas-pestle": { type: "formula", formula: "12" }, "ghost-step-tattoo": { type: "recoverAll" } };
    for ( const [id, recovery] of Object.entries(cases) ) {
      expect(dataFixPlan(charged({ period: "lr", ...recovery }), CONTENT[id].dataFixes).item, id)
        .toEqual({ "system.uses.recovery": [{ period: "dawn", ...recovery }] });
      expect(planIsEmpty(dataFixPlan(charged({ period: "dawn", ...recovery }), CONTENT[id].dataFixes)), id).toBe(true);
    }
  });

  it("the two items require attunement; one that says otherwise by hand is left alone", () => {
    for ( const id of ["duplicitous-manuscript", "teeth-of-dahlver-nar"] ) {
      expect(dataFixPlan({ system: { attunement: "" } }, CONTENT[id].dataFixes).item, id)
        .toEqual({ "system.attunement": "required" });
      expect(planIsEmpty(dataFixPlan({ system: { attunement: "optional" } }, CONTENT[id].dataFixes)), id).toBe(true);
    }
  });

  it("Demonomicon: save DC 20 for the six spells cast with charges, not for the one cast at will", () => {
    const activities = Object.fromEntries([...DEMONOMICON, AT_WILL].map(id => [id, cast(false)]));
    const plan = dataFixPlan({ system: { activities } }, CONTENT["demonomicon-of-iggwilv"].dataFixes);
    expect(Object.keys(plan.item).sort()).toEqual(DEMONOMICON.map(id => `system.activities.${id}.spell.challenge`).sort());
    for ( const value of Object.values(plan.item) ) expect(value).toEqual({ attack: null, save: 20, override: true });
    // A copy of the same identifier from another book has other activity ids: nothing is written.
    const other = { system: { activities: { aaaaaaaaaaaaaaa1: cast(false) } } };
    expect(planIsEmpty(dataFixPlan(other, CONTENT["demonomicon-of-iggwilv"].dataFixes))).toBe(true);
  });

  it("Laser Rifle: radiant when the damage type is missing; the reload activities are still added", () => {
    const fixes = CONTENT["laser-rifle"].dataFixes;
    const plan = dataFixPlan({ system: { damage: { base: { types: [] } }, activities: {} } }, fixes);
    expect(plan.item["system.damage.base.types"]).toEqual(["radiant"]);
    expect(Object.keys(plan.item)).toContain("system.activities.dasReloadAction0");
    const typed = dataFixPlan({ system: { damage: { base: { types: ["radiant"] } }, activities: {} } }, fixes);
    expect("system.damage.base.types" in typed.item).toBe(false);
  });
});
