import { describe, expect, it } from "vitest";
import { actorSummary, itemSummary, lossesOf, worldItemSummary } from "../module/scripts/core/diagnostic/sheet-summary.mjs";

const item = (id, type, system={}, extra={}) => ({ _id: id, name: id, type, system, ...extra });
const actor = (items, system={}, extra={}) => ({ name: "Hero", ownership: { default: 0, player1: 3 }, items,
  system: { abilities: { str: { value: 16 } }, skills: { ath: { value: 1 } }, currency: { gp: 100 },
    traits: { languages: { value: ["common", "elvish"] } }, favorites: [{ id: ".Item.sword" }], ...system }, ...extra });
const fighter = () => item("fighter", "class", { levels: 5, hd: { spent: 1 },
  advancement: { hp: { _id: "hp", type: "HitPoints", title: "Hit Points", value: { 1: "max", 2: 6 } }, empty: { _id: "empty", value: {} } } });
const sword = (system={}) => item("sword", "weapon", { quantity: 1, equipped: true, attuned: true, identified: true, uses: { spent: 0 }, ...system });
const derived = { level: 5, hpMax: 44, slots: { spell1: 2, pact: 0 }, abilities: { str: 16 } };
const summary = (items, system, d=derived) => actorSummary(actor(items, system), d);
const kinds = losses => losses.map(l => `${l.kind}:${l.what}`);

describe("sheet summary", () => {
  it("keeps what matters of an item and leaves cached spells out", () => {
    const s = itemSummary(fighter());
    expect(s).toMatchObject({ levels: 5, hdSpent: 1, quantity: null });
    expect(s.advancements).toEqual({ hp: { title: "Hit Points", keys: ["1", "2"] } });
    const a = summary([fighter(), item("cached", "spell", {}, { flags: { dnd5e: { cachedFor: ".Item.x.Activity.y" } } })]);
    expect(a.items.map(i => i.id)).toEqual(["fighter"]);
    expect(a.proficient).toEqual({ "skills.ath": 1 });
  });

  it("finds nothing between two equal summaries, nor in what was added or raised", () => {
    const before = summary([fighter(), sword()]);
    expect(lossesOf(before, summary([fighter(), sword()]))).toEqual([]);
    const more = summary([fighter(), sword({ quantity: 3 }), item("dash", "feat")], { currency: { gp: 150 } },
      { ...derived, hpMax: 50, slots: { spell1: 3, pact: 0 } });
    expect(lossesOf(before, more)).toEqual([]);
  });

  it("sees a class emptied like issue #456", () => {
    const emptied = fighter();
    emptied.system.levels = 1;
    emptied.system.advancement.hp.value = {};
    const losses = lossesOf(summary([fighter()]), summary([emptied], {}, { ...derived, level: 1, hpMax: 12 }));
    expect(kinds(losses)).toEqual(expect.arrayContaining(["levels:fighter", "advancement:fighter", "level:", "hpMax:"]));
    expect(losses.find(l => l.kind === "levels")).toMatchObject({ before: 5, after: 1 });
  });

  it("sees an item gone, a quantity down, a state unset, uses spent, a favourite lost", () => {
    const before = summary([fighter(), sword({ quantity: 20 })]);
    expect(kinds(lossesOf(before, summary([fighter()], { favorites: [] })))).toEqual(["missing:sword"]);
    expect(kinds(lossesOf(before, summary([fighter(), sword({ quantity: 20 })], { favorites: [] })))).toEqual(["favorite:.Item.sword"]);
    const worse = summary([fighter(), sword({ quantity: 3, equipped: false, attuned: false, identified: false, uses: { spent: 2 } })]);
    expect(kinds(lossesOf(before, worse))).toEqual(["quantity:sword", "equipped:sword", "attuned:sword", "identified:sword", "spent:sword"]);
  });

  it("lets a task remove what it announces, and the favourites of those items", () => {
    const before = summary([fighter(), sword()]);
    expect(lossesOf(before, summary([fighter()], { favorites: [] }), { removes: ["sword"] })).toEqual([]);
  });

  it("holds stored scores, proficiencies, languages, currency and ownership", () => {
    const before = summary([fighter()]);
    const after = actorSummary(actor([fighter()], { abilities: { str: { value: 10 } }, skills: { ath: { value: 0 } }, currency: { gp: 0 },
      traits: { languages: { value: ["common"] } } }, { ownership: { default: 0 } }), derived);
    expect(kinds(lossesOf(before, after))).toEqual(["ownership:player1", "ability:str", "proficiency:skills.ath", "trait:languages", "currency:gp"]);
  });

  it("holds derived values only for a task that does not touch effects", () => {
    const before = summary([fighter()]);
    const lower = summary([fighter()], {}, { ...derived, hpMax: 30, slots: { spell1: 1, pact: 0 }, abilities: { str: 12 } });
    expect(kinds(lossesOf(before, lower))).toEqual(["hpMax:", "ability:str", "slots:spell1"]);
    expect(lossesOf(before, lower, { effects: true })).toEqual([]);
  });

  it("sees a root gone, and a world item's folder and ownership", () => {
    const world = worldItemSummary({ ...sword(), folder: "f1", ownership: { default: 2 } });
    expect(lossesOf(world, null)).toEqual([{ kind: "gone", what: "sword" }]);
    const moved = worldItemSummary({ ...sword({ quantity: 0 }), folder: null, ownership: { default: 0 } });
    expect(kinds(lossesOf(world, moved))).toEqual(["ownership:default", "folder:sword", "quantity:sword"]);
  });
});
