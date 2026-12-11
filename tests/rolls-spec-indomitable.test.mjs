/**
 * ROLLS spec proof ROL-24: Indomitable Might (`scoreFloor`) — a Strength check or save whose total is below the Strength score is raised
 * to it. runtime/characters/feats.mjs sets a minimum on the d20 at dnd5e's `preRoll…V2` hooks (total ≥ score ⇔ d20 ≥ score − bonus); the
 * router is mocked and the handlers are called as dnd5e would call them.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  log: () => {}, loc: k => k, say: async () => {}, locEsc: k => k, waitForDice: async () => {}, logQuiet: () => {}
}));
vi.mock("../module/scripts/adapter/content/content.mjs", () => ({
  contentOf: item => ({ entry: item?.rule ?? null }), identifierOf: item => ({ id: item?.id ?? null })
}));

/** A flat bonus only: what the minimised parts add. */
globalThis.Roll = class {
  constructor(formula) { this.formula = formula; }
  evaluateSync() { return { total: this.formula.split("+").reduce((s, p) => s + (Number(p.trim()) || 0), 0) }; }
};
globalThis.game = { settings: { register: () => {} }, i18n: { localize: k => k, format: k => k } };

const { registerFeats } = await import("../module/scripts/runtime/characters/feats.mjs");

beforeEach(() => { routes.clear(); registerFeats(); });

const MIGHT = { id: "indomitable-might", rule: { scoreFloor: ["str"] } };
/** dnd5e's preRoll config for a d20 of this ability, with a +5 bonus, by a creature of Strength 20. */
const preRoll = (hook, { ability="str", items=[MIGHT], score=20, bonus=5 }={}) => {
  const roll = { parts: [String(bonus)], data: {}, options: {} };
  const config = { ability, rolls: [roll],
    subject: { name: "Barbarian", items, system: { abilities: { [ability]: { value: score } } }, getRollData: () => ({}) } };
  for ( const handler of routes.get(hook) ) handler(config);
  return roll.options.minimum ?? null;
};

describe("ROL-24 — Indomitable Might raises a Strength check or save below the Strength score to that score", () => {
  it("a Strength save and a Strength check (skills go through the same hook): the d20 cannot fall under score − bonus (20 − 5)", () => {
    expect(preRoll("dnd5e.preRollSavingThrowV2")).toBe(15);
    expect(preRoll("dnd5e.preRollAbilityCheckV2")).toBe(15);
  });

  it("opposite: another ability, a creature without the feature, or a bonus that already reaches the score: no minimum", () => {
    expect(preRoll("dnd5e.preRollSavingThrowV2", { ability: "dex" })).toBeNull();
    expect(preRoll("dnd5e.preRollAbilityCheckV2", { items: [] })).toBeNull();
    expect(preRoll("dnd5e.preRollSavingThrowV2", { score: 8, bonus: 9 })).toBeNull();
  });
});
