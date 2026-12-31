import { describe, expect, it } from "vitest";
import { actorSummary, gainsOf, itemSummary, lossesOf, worldItemSummary } from "../module/scripts/core/diagnostic/sheet-summary.mjs";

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

describe("§885: what a sheet gains, and what a container holds", () => {
  const change = (key, value) => ({ key, value });
  const effect = (id, key, value, extra={}) => ({ _id: id, name: id, transfer: true, system: { changes: [change(key, value)] }, ...extra });
  const DR = "system.traits.dr.value";
  const ring = (effects=[]) => item("ring", "equipment", { equipped: true }, { effects });
  const gains = (a, b) => gainsOf(a, b).map(g => `${g.kind}:${g.item ?? ""}:${g.effect ?? g.what}`);

  it("sees a free casting lost, not one spent", () => {
    const activities = { free: { _id: "free", type: "forward", consumption: { targets: [{ type: "itemUses", value: "1" }] } } };
    const spell = max => item("darkness", "spell", { uses: { max, spent: 0 }, activities });
    expect(kinds(lossesOf(summary([spell("1")]), summary([spell("")])))).toEqual(["freeCasts:darkness"]);
    expect(kinds(lossesOf(summary([spell("1")]), summary([spell("1")])))).toEqual([]);
  });
  it("sees coins, a container and a preparation lost", () => {
    const bag = gp => item("bag", "container", { currency: { gp } });
    const inside = container => item("rope", "loot", { container });
    const spell = prepared => item("bless", "spell", { prepared });
    const losses = lossesOf(summary([bag(200), inside("bag"), spell(1)]), summary([bag(0), inside(null), spell(0)]));
    expect(kinds(losses)).toEqual(["coins:bag|gp", "container:rope", "prepared:bless"]);
    expect(losses[0]).toMatchObject({ before: 200, after: 0 });
  });

  it("sees an effect newly at work, whatever it gives; not one asleep, off, or a template", () => {
    const none = summary([ring()]);
    expect(gains(none, summary([ring([effect("e", DR, "fire")])]))).toEqual(["effect:ring:e"]);
    expect(gains(none, summary([ring([effect("e", "system.attributes.ac.bonus", 1)])]))).toEqual(["effect:ring:e"]);
    expect(gains(none, summary([ring([effect("e", DR, "fire", { disabled: true }), effect("f", DR, "cold", { transfer: false })])]))).toEqual([]);
    const asleep = ring([effect("e", DR, "fire")]);
    asleep.flags = { dnd5e: { riders: { effect: ["e"] } } };
    expect(gains(none, summary([asleep]))).toEqual([]);
    expect(gains(summary([asleep]), summary([ring([effect("e", DR, "fire")])]))).toEqual(["effect:ring:e"]);
  });

  it("the same power under another id is no gain, twice is", () => {
    const before = summary([ring([effect("old", DR, "fire")])]);
    expect(gains(before, summary([ring([effect("new", DR, "fire")])]))).toEqual([]);
    expect(gains(before, summary([ring([effect("old", DR, "fire"), effect("new", DR, "fire")])]))).toEqual(["effect:ring:new"]);
  });

  it("on the creature: a light or a resistance, not a spell's bonus", () => {
    const withEffect = (key, value) => actorSummary(actor([], {}, { effects: [effect("s", key, value)] }), derived);
    expect(gains(summary([]), withEffect("token.light.bright", 20))).toEqual(["effect::s"]);
    expect(gains(summary([]), withEffect("system.attributes.ac.bonus", 1))).toEqual([]);
  });

  it("what is written on the sheet itself, and an effect that starts to apply", () => {
    const traits = dr => summary([], { traits: { dr: { value: dr }, languages: { value: ["common", "elvish"] } } });
    expect(gains(traits([]), traits(["cold"]))).toEqual(["stored::dr cold"]);
    const line = JSON.stringify(["ring", "e", DR, "fire"]);
    const r = ring([effect("e", DR, "fire")]);
    expect(gains(summary([r]), summary([r], {}, { ...derived, applied: [line] }))).toEqual(["applied:ring:e"]);
    expect(gains(summary([r], {}, { ...derived, applied: [line] }), summary([r], {}, { ...derived, applied: [line] }))).toEqual([]);
  });
});
