/**
 * Rolls spec (prive/specs/ROLLS.md) ROL-21 and ROL-66.
 *  - ROL-21: runtime/items/armor-training.mjs handles dnd5e's `dnd5e.preRollAbilityCheckV2` (every ability check: dnd5e 6 also calls it
 *    for a skill, a tool and Initiative — hookNames `[type, "abilityCheck", "d20Test"]` and `["initiativeDialog", "abilityCheck",
 *    "d20Test"]`) and `dnd5e.preRollSavingThrowV2`; the router is mocked and the handlers are called as dnd5e would.
 *  - ROL-66: adapter/rolls/heroic.mjs `askHeroic` asks the connected player who owns the character (`rollerFor`), otherwise answers on
 *    this client (the GM's); the window itself (`handleChoiceQuery`) and the player query are mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const routes = new Map();
const asked = [];
let roller = null;
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {}, loc: k => k }));
vi.mock("../module/scripts/adapter/spells/concentration.mjs", () => ({ rollerFor: () => roller }));
vi.mock("../module/scripts/adapter/table/player-wait.mjs", () => ({
  waitLabel: k => k, queryPlayer: async (user, query, payload) => { asked.push(["player", user?.id]); return { id: "keep" }; }
}));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({
  handleChoiceQuery: async () => { asked.push(["here"]); return { id: "keep" }; }
}));

globalThis.game = { user: { id: "gm" }, users: { get: id => ({ id }) }, settings: { get: () => "on" }, i18n: { localize: k => k } };

const { registerArmorTraining } = await import("../module/scripts/runtime/items/armor-training.mjs");
const { askHeroic } = await import("../module/scripts/adapter/rolls/heroic.mjs");

describe("ROL-21 — armor worn without training: Disadvantage on Strength and Dexterity checks (Initiative included) and saves only", () => {
  beforeEach(() => { routes.clear(); registerArmorTraining(); });

  /** A character wearing armor it is (not) trained with. */
  const wearer = ({ trained=false, type="character" }={}) => ({ documentName: "Actor", name: "Wearer", type,
    system: { attributes: { ac: { equippedArmor: { name: "Chain Mail", system: { proficiencyMultiplier: trained ? 1 : 0 } } } } } });
  const roll = (hook, ability, subject) => {
    const config = { subject, ability, rolls: [{ options: {} }] };
    for ( const handler of routes.get(hook) ) handler(config);
    return config.rolls[0].options.disadvantage === true;
  };
  const check = (ability, subject=wearer()) => roll("dnd5e.preRollAbilityCheckV2", ability, subject);
  const save = (ability, subject=wearer()) => roll("dnd5e.preRollSavingThrowV2", ability, subject);

  it("Strength and Dexterity checks (a skill, a tool and Initiative go through the same hook with their ability) and saves: Disadvantage", () => {
    expect(check("str")).toBe(true);
    expect(check("dex")).toBe(true);
    expect(save("str")).toBe(true);
    expect(save("dex")).toBe(true);
  });

  it("opposite: the other abilities, a trained wearer, an NPC: no Disadvantage", () => {
    for ( const ability of ["con", "int", "wis", "cha"] ) {
      expect(check(ability), ability).toBe(false);
      expect(save(ability), ability).toBe(false);
    }
    expect(check("dex", wearer({ trained: true }))).toBe(false);
    expect(save("str", wearer({ type: "npc" }))).toBe(false);
  });
});

describe("ROL-66 — the Heroic Inspiration question goes to the connected player who owns the character, otherwise to the GM", () => {
  beforeEach(() => { asked.length = 0; });
  const actor = { name: "Hero", uuid: "Actor.hero" };

  it("a connected owner player: the question goes to that player", async () => {
    roller = "player1";
    await askHeroic(actor, { failed: true });
    expect(asked).toEqual([["player", "player1"]]);
  });

  it("opposite: no connected owner, or this client is the roller: the question opens here, on the GM's client", async () => {
    roller = null;
    await askHeroic(actor, { failed: true });
    roller = "gm";
    await askHeroic(actor, { failed: true });
    expect(asked).toEqual([["here"], ["here"]]);
  });
});
