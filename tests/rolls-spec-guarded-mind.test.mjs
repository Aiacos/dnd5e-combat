/**
 * ROLLS spec proofs: a feature that turns a failed save into a success (Mage Slayer's Guarded Mind, `rollBonus.succeed`), Lucky's
 * extra d20, a die paid by a Reaction, the added die's own card, and the GM's Heroic Inspiration menu entry. The adapter's offer runs with its question and Foundry's documents faked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../module/scripts/adapter/content/content.mjs", () => ({
  hasClassFeature: () => false,
  contentOf: item => ({ entry: item.rule ?? null }),
  identifierOf: item => ({ id: item.identifier ?? null })
}));
const asked = [];
let answer = "yes";
const budget = { reaction: 1 };
const written = [];
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  combatantFor: actor => (actor?.inCombat ? { id: "cbt" } : null),
  readBudget: () => ({ ...budget }),
  writeBudget: async (combatant, b) => { written.push(b); },
  distanceBetween: () => 0
}));
vi.mock("../module/scripts/adapter/engine/choices.mjs", () => ({
  askChoice: vi.fn(async (actor, question) => { asked.push(question); return { id: answer }; })
}));

const { offerRollBonus } = await import("../module/scripts/adapter/characters/inspiration.mjs");
const { SHIPPED } = await import("../module/scripts/content/index.mjs");

const cards = [];
globalThis.game = { i18n: { format: (key, data) => `${key} ${JSON.stringify(data ?? {})}`, localize: key => key } };
globalThis.ChatMessage = { create: vi.fn(async data => { cards.push(data); return data; }), implementation: { getSpeaker: () => ({}) } };

/** A Mage Slayer feat with one use left, its activity paying from the item's uses. */
function mageSlayer({ left=1 }={}) {
  const item = { name: "Mage Slayer", type: "feat", identifier: "mage-slayer", rule: SHIPPED["mage-slayer"],
    system: { uses: { max: 1, value: left, spent: 1 - left } } };
  const activity = { id: SHIPPED["mage-slayer"].rollBonus.activity, item, consumption: { targets: [{ type: "itemUses", target: "" }] },
    use: vi.fn(async () => ({})) };
  item.system.activities = { get: id => (id === activity.id ? activity : undefined) };
  return { item, activity };
}
const actorWith = item => ({ uuid: "Actor.hero", name: "Hero", items: [item] });
const failedSave = (ability, extra={}) => ({ kind: "save", what: "save", total: 11, needed: 14, ability, ...extra });

let nextDie = 17;
const rolled = [];
globalThis.Roll = class { constructor(formula) { this.formula = formula; }
  async evaluate() { this.total = nextDie; return this; }
  async toMessage(data) { rolled.push({ formula: this.formula, total: this.total, ...data }); return data; } };

beforeEach(() => { asked.length = 0; cards.length = 0; rolled.length = 0; written.length = 0; answer = "yes"; nextDie = 17; budget.reaction = 1; });

describe("ROL-86 — Guarded Mind turns a failed Intelligence, Wisdom or Charisma save into a success and spends its use", () => {
  it("a failed Wisdom save: the question is asked, « yes » uses the activity, a card is posted, the gap to the DC is added", async () => {
    const { item, activity } = mageSlayer();
    const added = await offerRollBonus(actorWith(item), failedSave("wis"));
    expect(asked).toHaveLength(1);
    expect(asked[0].options.map(o => o.id)).toEqual(["no", "yes"]);
    expect(activity.use).toHaveBeenCalledTimes(1);
    expect(added).toBe(3);
    expect(cards[0].flags["dnd5e-combat"].rollBonus).toMatchObject({ item: "mage-slayer", kind: "save", added: 3, succeed: true });
  });

  it("« no »: nothing is used, nothing is added", async () => {
    answer = "no";
    const { item, activity } = mageSlayer();
    expect(await offerRollBonus(actorWith(item), failedSave("cha"))).toBe(0);
    expect(activity.use).not.toHaveBeenCalled();
    expect(cards).toHaveLength(0);
  });

  it("opposite: a Dexterity save, a success, no use left, or a check: no question", async () => {
    const cases = [
      [mageSlayer(), failedSave("dex")],
      [mageSlayer(), failedSave("int", { total: 15 })],
      [mageSlayer({ left: 0 }), failedSave("wis")],
      [mageSlayer(), { ...failedSave("wis"), kind: "check" }]
    ];
    for ( const [{ item, activity }, roll] of cases ) {
      expect(await offerRollBonus(actorWith(item), roll)).toBe(0);
      expect(activity.use).not.toHaveBeenCalled();
    }
    expect(asked).toHaveLength(0);
  });
});

describe("ROL-72 — the GM gives or removes Heroic Inspiration from a character's token menu; not for an NPC", () => {
  const menu = readFileSync(new URL("../module/scripts/ui/menu-entries-gm.mjs", import.meta.url), "utf8");
  const heroic = readFileSync(new URL("../module/scripts/runtime/rolls/heroic.mjs", import.meta.url), "utf8");
  const entry = menu.slice(menu.indexOf("function heroicEntry"), menu.indexOf("}", menu.indexOf("run: () => setHeroic")) + 1);

  it("the menu entry exists only for the GM and a character, and toggles the current state", () => {
    expect(entry).toMatch(/if \( !game\.user\.isGM \|\| \(actor\?\.type !== "character"\) \) return null;/);
    expect(entry).toMatch(/Heroique\.MenuRetirer.*Heroique\.MenuDonner/s);
    expect(entry).toMatch(/run: \(\) => setHeroic\(actor, !on\)/);
  });

  it("setting it writes the sheet's Heroic Inspiration and posts a chat card « given » or « removed »; an NPC is refused", () => {
    const set = heroic.slice(heroic.indexOf("export async function setHeroic"), heroic.indexOf("\n}\n", heroic.indexOf("export async function setHeroic")));
    expect(set).toMatch(/if \( \(actor\?\.type !== "character"\) \|\| .* \) return false;/);
    expect(set).toMatch(/actor\.update\(\{ "system\.attributes\.inspiration": !!on \}\)/);
    expect(set).toMatch(/ChatMessage\.create\(/);
    expect(set).toMatch(/heroic: \{ kind: on \? "given" : "removed" \}/);
  });
});

/** A feature with one use and an activity of the given activation, whose rule is `rule`. */
function feature(identifier, rule, { activation="special", formula=null }={}) {
  const item = { name: identifier, type: "feat", identifier, rule, system: { uses: { max: 1, value: 1, spent: 0 } } };
  const activity = { id: rule.rollBonus.activity, item, activation: { type: activation }, roll: formula ? { formula } : undefined,
    consumption: { targets: [{ type: "itemUses", target: "" }] }, use: vi.fn(async () => ({})), getRollData: () => ({}) };
  item.system.activities = { get: id => (id === activity.id ? activity : undefined) };
  return { item, activity };
}

describe("ROL-81 — Lucky: one more d20 is rolled and the better one kept, on an attack, a save or a check", () => {
  it("Lucky is shipped for attacks, saves and checks", () => {
    expect(SHIPPED.lucky.rollBonus).toMatchObject({ on: ["attack", "save", "check"], luck: true });
  });

  it("a d20 of 6 and a new d20 of 17: 11 is added (the better die kept), on its own card", async () => {
    const { item, activity } = feature("lucky", SHIPPED.lucky);
    for ( const kind of ["attack", "save", "check"] ) {
      rolled.length = 0;
      expect(await offerRollBonus({ uuid: "Actor.hero", name: "Hero", items: [item], getRollData: () => ({}) },
        { kind, what: kind, total: 9, needed: 14, d20: 6 })).toBe(11);
      expect(rolled[0]).toMatchObject({ formula: "1d20", flags: { "dnd5e-combat": { rollBonus: { item: "lucky", added: 11, luck: { old: 6, new: 17 } } } } });
    }
    expect(activity.use).toHaveBeenCalledTimes(3);
  });

  it("opposite: a new d20 lower than the first adds nothing; the d20 of the roll unknown: no question", async () => {
    nextDie = 3;
    const { item } = feature("lucky", SHIPPED.lucky);
    const actor = { uuid: "Actor.hero", name: "Hero", items: [item], getRollData: () => ({}) };
    expect(await offerRollBonus(actor, { kind: "save", what: "save", total: 9, needed: 14, d20: 6 })).toBe(0);
    asked.length = 0;
    expect(await offerRollBonus(actor, { kind: "save", what: "save", total: 9, needed: 14, d20: null })).toBe(0);
    expect(asked).toHaveLength(0);
  });
});

describe("ROL-88 — a feature that costs a Reaction is offered only when the bearer's Reaction is free, and spends it", () => {
  const rule = { rollBonus: { activity: "reactionDie00001", on: ["save"] } };
  const bearer = item => ({ uuid: "Actor.hero", name: "Hero", items: [item], inCombat: true, getRollData: () => ({}) });

  it("Reaction free: offered, and the Reaction is spent", async () => {
    const { item } = feature("reaction-die", rule, { activation: "reaction", formula: "1d4" });
    expect(await offerRollBonus(bearer(item), { kind: "save", what: "save", total: 9, needed: 14 })).toBe(17);
    expect(asked).toHaveLength(1);
    expect(written).toEqual([{ reaction: 0 }]);
  });

  it("opposite: the Reaction already spent — no question, nothing added", async () => {
    budget.reaction = 0;
    const { item, activity } = feature("reaction-die", rule, { activation: "reaction", formula: "1d4" });
    expect(await offerRollBonus(bearer(item), { kind: "save", what: "save", total: 9, needed: 14 })).toBe(0);
    expect(asked).toHaveLength(0);
    expect(activity.use).not.toHaveBeenCalled();
  });
});

describe("ROL-91 — a feature's added die is posted on its own card; the original roll is not rewritten", () => {
  it("the die is rolled and posted as a new message flagged with the feature; nothing touches the roll it adds to", async () => {
    const { item } = feature("added-die", { rollBonus: { activity: "addedDie00000001", on: ["check"] } }, { formula: "1d10" });
    const original = Object.freeze({ total: 9, formula: "1d20 + 3" });
    const added = await offerRollBonus({ uuid: "Actor.hero", name: "Hero", items: [item], getRollData: () => ({}) },
      { kind: "check", what: "check", total: original.total, needed: 14 });
    expect(added).toBe(17);
    expect(rolled).toHaveLength(1);
    expect(rolled[0]).toMatchObject({ formula: "1d10", flags: { "dnd5e-combat": { rollBonus: { item: "added-die", kind: "check", added: 17 } } } });
    expect(original).toEqual({ total: 9, formula: "1d20 + 3" });
  });
});
