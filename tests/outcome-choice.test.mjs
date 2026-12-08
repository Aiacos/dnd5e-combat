import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { applicationPlan, OUTCOME_DAMAGE, OUTCOME_GRAPPLE } from "../module/scripts/core/engine/action.mjs";

const target = token => ({ token, actor: `Actor.${token}`, name: token, ac: 10, hit: true, critical: false, unaffected: null, save: null,
  damage: null, effects: [], times: 1, halved: false, sculpted: false, evasion: false });
const resolution = choice => ({
  plan: { attack: true, damage: { parts: [] }, save: null, heal: false, darts: 0, effects: [{ id: "Item.x.ActiveEffect.curse", activity: "a" }], steps: [],
    choice: { outcome: { escapeDc: 11 }, options: [{ id: OUTCOME_DAMAGE, label: "d" }, { id: OUTCOME_GRAPPLE, label: "g" }] } },
  targets: [target("A")], choice, step: "awaitingRolls", pending: []
});

describe("§504 (B24) : agripper au lieu d'infliger les dégâts", () => {
  it("schéma : choice { outcome: [\"damage\", \"grapple\"], grapple: { escapeDc } }", () => {
    expect(validateEntry({ choice: { outcome: ["damage", "grapple"], grapple: { escapeDc: 11 } } })).toEqual([]);
    expect(validateEntry({ choice: { outcome: ["grapple", "damage"] } })).toEqual([]);
    expect(validateEntry({ choice: { outcome: ["damage"] } })).toEqual([expect.stringContaining("outcome")]);
    expect(validateEntry({ choice: { outcome: ["damage", "grapple"], effects: "one" } })).toEqual([expect.stringContaining("alone")]);
    expect(validateEntry({ choice: { outcome: ["damage", "grapple"], grapple: { escapeDc: 0 } } })).toEqual([expect.stringContaining("grapple")]);
    expect(validateEntry({ choice: { effects: "one", grapple: { escapeDc: 11 } } })).toEqual([expect.stringContaining("only with outcome")]);
    expect(validateEntry({ choice: { effects: "one" } })).toEqual([]);
  });
  it("les dégâts choisis : multiplicateur 1, pas d'empoignade", () => {
    const [entry] = applicationPlan(resolution(OUTCOME_DAMAGE));
    expect(entry.multiplier).toBe(1);
    expect(entry.steps).toEqual([]);
    expect(entry.effects.map(e => e.id)).toEqual(["Item.x.ActiveEffect.curse"]);   // les effets du coup restent
  });
  it("l'empoignade choisie : aucun dégât, Agrippé au DD d'évasion déclaré", () => {
    const [entry] = applicationPlan(resolution(OUTCOME_GRAPPLE));
    expect(entry.multiplier).toBe(0);
    expect(entry.steps).toEqual([{ type: "status", status: "grappled", escapeDc: 11 }]);
    expect(entry.effects.map(e => e.id)).toEqual(["Item.x.ActiveEffect.curse"]);
  });
});
