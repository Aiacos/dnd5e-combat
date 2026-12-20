import { describe, it, expect } from "vitest";
import { dataFixPlan, planIsEmpty, validateDataFixes, withDataFixes } from "../module/scripts/core/content/data-fixes.mjs";
import { HEROES_OF_FAERUN } from "../module/scripts/content/heroes-of-faerun.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

// Synthetic data in the shape of the installed module's items (dnd-heroes-faerun 2.1.1): ids and values only.
const fixes = id => CONTENT[id].dataFixes;
const SAVE_KEYS = ["str", "dex", "con", "int", "wis", "cha"].map(a => `system.abilities.${a}.save.roll.mode`).concat("system.attributes.death.roll.mode");
const modes = value => SAVE_KEYS.map((key, i) => ({ _id: `chg${i}`, key, type: "add", value, priority: null, phase: "initial", conditions: "{}", replacement: "" }));
const act = (id, extra) => ({ system: { activities: { [id]: extra } } });

describe("Heroes of Faerûn module: data fixes (lot F0)", () => {
  it("every list is valid, and reaches the shipped content", () => {
    for ( const [id, entry] of Object.entries(HEROES_OF_FAERUN) ) {
      expect(validateDataFixes(entry.dataFixes ?? [{ path: "system.x", value: 1 }]), id).toEqual([]);
      expect(CONTENT[id].dataFixes, id).toEqual(entry.dataFixes);
    }
  });

  it("Alustriel's Mooncloak: the dead effect link points to the module's effect; a hand-made link stays", () => {
    const source = act("ZUsvcO7aXBD8Z9xs", { effects: [{ _id: "hofEffMoonlight0", uuid: null, level: { min: null, max: null } }] });
    const plan = dataFixPlan(source, fixes("mooncloak"));
    expect(plan.item["system.activities.ZUsvcO7aXBD8Z9xs.effects"][0].uuid).toBe("Compendium.dnd-heroes-faerun.effects.ActiveEffect.hofeffMoonlight0");
    const again = withDataFixes(source, fixes("mooncloak")).data;
    expect(planIsEmpty(dataFixPlan(again, fixes("mooncloak")))).toBe(true);
    expect(planIsEmpty(dataFixPlan(act("ZUsvcO7aXBD8Z9xs", { effects: [{ _id: "aaaaaaaaaaREMOTE", uuid: "Compendium.x.y.ActiveEffect.z" }] }), fixes("mooncloak")))).toBe(true);
  });

  it("Moon's Inspiration: the link to the missing effect is removed", () => {
    const plan = dataFixPlan(act("r5uxsrRfriTV142Q", { effects: [{ _id: "ndVlhZQOg940ezfr", uuid: null, level: {} }] }), fixes("moons-inspiration"));
    expect(plan.item).toEqual({ "system.activities.r5uxsrRfriTV142Q.effects": [] });
    expect(planIsEmpty(dataFixPlan(act("r5uxsrRfriTV142Q", { effects: [] }), fixes("moons-inspiration")))).toBe(true);
    expect(planIsEmpty(dataFixPlan(act("r5uxsrRfriTV142Q", { effects: [{ _id: "otherEffect000000" }] }), fixes("moons-inspiration")))).toBe(true);
  });

  it("Effulgent Spheres: Thunder Sphere resists thunder, Energy Blast is ranged; a hand-set value stays", () => {
    const acid = [{ _id: "4R9zf6snDf7uHm67", key: "system.traits.dr.value", type: "add", value: "acid", priority: null, phase: "initial" }];
    const source = { ...act("waTx1EQN0rVbAgQs", { attack: { type: { value: "", classification: "" } } }), effects: [{ _id: "R2rdmvqYSGl1cHhD", system: { changes: acid } }] };
    const plan = dataFixPlan(source, fixes("effulgent-spheres"));
    expect(plan.effects).toHaveLength(1);
    expect(plan.effects[0]["system.changes"]).toHaveLength(1);
    expect(plan.effects[0]["system.changes"][0]).toMatchObject({ _id: "4R9zf6snDf7uHm67", key: "system.traits.dr.value", value: "thunder" });
    expect(plan.item["system.activities.waTx1EQN0rVbAgQs.attack.type.value"]).toBe("ranged");
    const done = withDataFixes(source, fixes("effulgent-spheres")).data;
    expect(planIsEmpty(dataFixPlan(done, fixes("effulgent-spheres")))).toBe(true);
    const byHand = { ...act("waTx1EQN0rVbAgQs", { attack: { type: { value: "melee" } } }),
      effects: [{ _id: "R2rdmvqYSGl1cHhD", system: { changes: [{ ...acid[0], value: "force" }] } }] };
    expect(planIsEmpty(dataFixPlan(byHand, fixes("effulgent-spheres")))).toBe(true);
  });

  it("Holy Star of Mystra: ranged, Force or Radiant on the one part, the rest of the part kept", () => {
    const part = { custom: { enabled: false, formula: "" }, number: 4, denomination: 10, bonus: "@mod", types: ["radiant"], scaling: { mode: "", number: 1 }, modifiers: [] };
    const source = act("y2TqbGhkeDe8oiei", { attack: { type: { value: "" } }, damage: { parts: [part] } });
    const plan = dataFixPlan(source, fixes("holy-star-of-mystra"));
    expect(plan.item["system.activities.y2TqbGhkeDe8oiei.attack.type.value"]).toBe("ranged");
    expect(plan.item["system.activities.y2TqbGhkeDe8oiei.damage.parts"]).toEqual([{ ...part, types: ["force", "radiant"] }]);
    expect(planIsEmpty(dataFixPlan(withDataFixes(source, fixes("holy-star-of-mystra")).data, fixes("holy-star-of-mystra")))).toBe(true);
    const byHand = act("y2TqbGhkeDe8oiei", { attack: { type: { value: "" } }, damage: { parts: [{ ...part, types: ["fire"] }] } });
    expect(Object.keys(dataFixPlan(byHand, fixes("holy-star-of-mystra")).item)).toEqual(["system.activities.y2TqbGhkeDe8oiei.attack.type.value"]);
  });

  it("Syluné's Viper: Venomous Bite is ranged; a melee set by hand elsewhere in the list does not matter, ranged stays", () => {
    expect(dataFixPlan(act("f1nWOZVSG7Tv13yz", { attack: { type: { value: "" } } }), fixes("sylunes-viper")).item)
      .toEqual({ "system.activities.f1nWOZVSG7Tv13yz.attack.type.value": "ranged" });
    expect(planIsEmpty(dataFixPlan(act("f1nWOZVSG7Tv13yz", { attack: { type: { value: "ranged" } } }), fixes("sylunes-viper")))).toBe(true);
    expect(planIsEmpty(dataFixPlan(act("f1nWOZVSG7Tv13yz", { attack: { type: { value: "melee" } } }), fixes("sylunes-viper")))).toBe(true);
  });

  it("Laeral's Silver Lance: creatures of the caster's choice; already true stays", () => {
    expect(dataFixPlan({ system: { target: { affects: { choice: false } } } }, fixes("silver-lance")).item).toEqual({ "system.target.affects.choice": true });
    expect(planIsEmpty(dataFixPlan({ system: { target: { affects: { choice: true } } } }, fixes("silver-lance")))).toBe(true);
  });

  for ( const [id, effect] of [["fairy-trickster", "qcGxA9i7QOy0g0Ak"], ["harper-teamwork", "BaE0kAZ4BsdIqdx6"]] ) {
    it(`${id}: the seven roll modes turn to Disadvantage, ids and other fields kept; a hand-set mode stays`, () => {
      // Fairy Trickster also gets its created Faerie Trod Trotter effect (lot F8 B2): present in the fixed source, so the plan is empty.
      const trod = (id === "fairy-trickster") ? [{ _id: "hofTrodTrotter01", name: "Faerie Trod Trotter" }] : [];
      const source = { effects: [{ _id: effect, system: { changes: modes(1) } }, ...trod] };
      const plan = dataFixPlan(source, fixes(id));
      const written = plan.effects[0]["system.changes"];
      expect(written).toHaveLength(7);
      expect(written.map(c => c.value)).toEqual(Array(7).fill(-1));
      expect(new Set(written.map(c => c._id)).size).toBe(7);
      expect(written.every(c => /^[A-Za-z0-9]{16}$/.test(c._id))).toBe(true);
      expect(written.map(c => c.key)).toEqual(SAVE_KEYS);
      expect(planIsEmpty(dataFixPlan(withDataFixes(source, fixes(id)).data, fixes(id)))).toBe(true);
      const hand = modes(1); hand[2].value = 0;
      expect(planIsEmpty(dataFixPlan({ effects: [{ _id: effect, system: { changes: hand } }, ...trod] }, fixes(id)))).toBe(true);
      expect(planIsEmpty(dataFixPlan({ effects: [{ _id: effect, system: { changes: modes(-1) } }, ...trod] }, fixes(id)))).toBe(true);
    });
  }

  it("Purple Dragon Commandant: the Dexterity version targets an ally; a hand-set target stays", () => {
    const at = type => act("oyIadFvvvNunWpZg", { target: { affects: { type } } });
    expect(dataFixPlan(at("creature"), fixes("purple-dragon-commandant")).item).toEqual({ "system.activities.oyIadFvvvNunWpZg.target.affects.type": "ally" });
    expect(planIsEmpty(dataFixPlan(at("ally"), fixes("purple-dragon-commandant")))).toBe(true);
    expect(planIsEmpty(dataFixPlan(at("enemy"), fixes("purple-dragon-commandant")))).toBe(true);
  });

  it("Genie's Splendor: its Armor Class effect holds without armor, Shield allowed (not `unarmored`)", () => {
    const rule = CONTENT["genies-splendor"].effectWhile.AqAGiOdrE34lqRTt;
    expect(rule.if).toEqual({ notArmor: ["light", "medium", "heavy"] });
    expect(JSON.stringify(rule)).not.toContain("unarmored");
  });
});
