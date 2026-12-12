/** §628 — the GM's effect applier: what is decided without Foundry (synthetic data only). */
import { describe, it, expect } from "vitest";
import {
  ROW_KINDS, DURATION_PRESETS, bareCopy, distinctActors, durationData, durationSummary, filterRows, isAppliedCopy, isApplicable,
  isCreatureKey, kindOfItemType, recipients, rowsFromActorIndex, RECENT_MAX, cleanMemos, memoOf, openingRows, pushRecent, statusKey, toggleEffectFavourite, rowsFromIndex, rowsFromStatuses, rowsFromWorldItems, searchable, validCustom, warningsOf
} from "../module/scripts/core/effects/effect-applier.mjs";

const SPELLS = { id: "any.spells", type: "Item", label: "Spells", source: "Any Book" };
const ENTRIES = [
  { _id: "item000000000001", name: "Blessing of Test", type: "spell", effects: [
    { _id: "eff0000000000001", name: "Blessed", img: "bless.webp", type: "base", transfer: false, statuses: [],
      duration: { value: 60, units: "seconds", expiry: "turnStart" } }
  ] },
  { _id: "item000000000002", name: "Cloak of Test", type: "equipment", effects: [
    { _id: "eff0000000000002", name: "Cloak Bonus", img: "cloak.webp", type: "base", transfer: true, statuses: [], duration: {} }
  ] },
  { _id: "item000000000003", name: "Élan Weapon", type: "spell", effects: [
    { _id: "eff0000000000003", name: "Élan", img: "w.webp", type: "enchantment", transfer: false, statuses: [], duration: {} },
    { _id: "eff0000000000004", name: "Held", img: "h.webp", type: "base", transfer: false, statuses: ["restrained"], duration: { expiry: "targetEnd" } },
    { _id: "eff0000000000005" }
  ] },
  { _id: "item000000000004", name: "No Effect", type: "feat", effects: [] },
  { name: "broken" }
];

describe("effect applier: rows", () => {
  it("builds one row per embedded effect of an Item index, with its uuid and its item", () => {
    const rows = rowsFromIndex(SPELLS, ENTRIES);
    expect(rows.map(r => r.name)).toEqual(["Blessed", "Cloak Bonus", "Élan", "Held"]);
    expect(rows[0]).toMatchObject({ uuid: "Compendium.any.spells.Item.item000000000001.ActiveEffect.eff0000000000001", kind: "spell",
      itemName: "Blessing of Test", pack: "any.spells", source: "Any Book", transfer: false,
      duration: { value: 60, units: "seconds", expiry: "turnStart" } });
    expect(rows[1].kind).toBe("equipment");
    expect(rows[3].statuses).toEqual(["restrained"]);
    expect(rows[3].duration).toEqual({ value: null, units: null, expiry: "targetEnd" });
  });

  it("reads an ActiveEffect compendium entry as the effect itself", () => {
    const rows = rowsFromIndex({ id: "any.effects", type: "ActiveEffect" }, [{ _id: "eff0000000000009", name: "AC +1", img: "a.webp" }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ uuid: "Compendium.any.effects.ActiveEffect.eff0000000000009", kind: "other", itemName: null, type: "base" });
  });

  it("reads world items and statuses", () => {
    const world = rowsFromWorldItems([{ uuid: "Item.a", name: "Homemade", type: "feat",
      effects: [{ _id: "eff000000000000a", uuid: "Item.a.ActiveEffect.eff000000000000a", name: "Glow", img: "g.webp" }] }], "My World");
    expect(world[0]).toMatchObject({ kind: "world", uuid: "Item.a.ActiveEffect.eff000000000000a", itemName: "Homemade", source: "My World" });
    const statuses = rowsFromStatuses([{ id: "prone", name: "Prone", img: "p.svg" }]);
    expect(statuses[0]).toMatchObject({ key: "status:prone", status: "prone", kind: "status", uuid: null });
  });

  it("knows the kinds", () => {
    expect(kindOfItemType("weapon")).toBe("equipment");
    expect(kindOfItemType("facility")).toBe("other");
    expect(ROW_KINDS).toContain("status");
  });
});

describe("effect applier: search", () => {
  const rows = [...rowsFromStatuses([{ id: "blinded", name: "Blinded", img: "" }, { id: "prone", name: "Prone", img: "" }]),
    ...rowsFromIndex(SPELLS, ENTRIES)];

  it("hides enchantments always, and passive effects unless asked", () => {
    expect(filterRows(rows).rows.map(r => r.name)).toEqual(["Blessed", "Blinded", "Held", "Prone"]);
    expect(filterRows(rows, { passive: true }).rows.map(r => r.name)).toContain("Cloak Bonus");
    expect(filterRows(rows, { passive: true }).rows.map(r => r.name)).not.toContain("Élan");
    expect(isApplicable(rows.find(r => r.name === "Élan"))).toBe(false);
  });

  it("searches the effect's name and its item's name, without accents or case", () => {
    expect(filterRows(rows, { query: "blessing" }).rows.map(r => r.name)).toEqual(["Blessed"]);
    expect(filterRows(rows, { query: "ELAN" }).rows.map(r => r.name)).toEqual(["Held"]);
    expect(filterRows(rows, { query: "bl" }).rows.map(r => r.name)).toEqual(["Blessed", "Blinded"]);
    expect(filterRows(rows, { query: "test bless" }).rows.map(r => r.name)).toEqual(["Blessed"]);
    expect(filterRows(rows, { query: "nothing" })).toEqual({ rows: [], total: 0 });
    expect(searchable("  Béni   du Ciel ")).toBe("beni du ciel");
  });

  it("puts first the names that start with the query, filters by kind, and limits", () => {
    const list = [...rows, ...rowsFromStatuses([{ id: "x", name: "Unblessed", img: "" }])];
    expect(filterRows(list, { query: "bless" }).rows.map(r => r.name)).toEqual(["Blessed", "Unblessed"]);
    expect(filterRows(rows, { kind: "status" }).rows.map(r => r.name)).toEqual(["Blinded", "Prone"]);
    expect(filterRows(rows, { limit: 2 })).toMatchObject({ total: 4 });
    expect(filterRows(rows, { limit: 2 }).rows).toHaveLength(2);
  });
});

describe("effect applier: warnings", () => {
  const rows = rowsFromIndex(SPELLS, ENTRIES);
  it("warns for a passive effect, a marker and an item's effect; never for a status", () => {
    expect(warningsOf(rows[0])).toEqual(["bare"]);
    expect(warningsOf(rows[0], { changes: 0 })).toEqual(["marker", "bare"]);
    expect(warningsOf(rows[0], { changes: 2 })).toEqual(["bare"]);
    expect(warningsOf(rows[1], { changes: 1 })).toEqual(["passive", "bare"]);
    expect(warningsOf(rows[3], { changes: 0 })).toEqual(["bare"]);   // it carries a status: not a marker
    expect(warningsOf(rowsFromStatuses([{ id: "prone", name: "Prone", img: "" }])[0], { changes: 0 })).toEqual([]);
  });
});

describe("effect applier: durations", () => {
  it("writes each preset", () => {
    expect(durationData("own")).toBeNull();
    expect(durationData("round")).toEqual({ value: 1, units: "rounds", expiry: "turnStart", expired: false });
    expect(durationData("tenMinutes")).toMatchObject({ value: 10, units: "minutes" });
    expect(durationData("eightHours")).toMatchObject({ value: 8, units: "hours" });
    expect(durationData("targetEnd")).toEqual({ value: null, units: "seconds", expiry: "targetEnd", expired: false });
    expect(durationData("longRest")).toMatchObject({ value: null, expiry: "longRest" });
    expect(durationData("permanent")).toEqual({ value: null, units: "seconds", expiry: null, expired: false });
    for ( const preset of DURATION_PRESETS ) {
      if ( ["own", "custom"].includes(preset) ) continue;
      expect(durationData(preset), preset).not.toBeNull();
    }
  });

  it("accepts a custom duration only when it can be written, and never the unit « turns »", () => {
    expect(durationData("custom", { value: "3", units: "hours", expiry: "turnEnd" })).toEqual({ value: 3, units: "hours", expiry: "turnEnd", expired: false });
    expect(durationData("custom", { value: 2, units: "turns" })).toMatchObject({ value: 2, units: "rounds", expiry: "turnStart" });
    expect(validCustom({ value: 0 })).toBe(false);
    expect(validCustom({ value: "abc" })).toBe(false);
    expect(validCustom({ value: 2.9, units: "days" })).toBe(true);
  });

  it("summarises a stored duration", () => {
    expect(durationSummary({ value: 60, units: "seconds", expiry: "turnStart" })).toEqual({ kind: "timed", value: 60, units: "seconds", expiry: "turnStart" });
    expect(durationSummary({ value: null, expiry: "targetEnd" })).toEqual({ kind: "event", expiry: "targetEnd" });
    expect(durationSummary({})).toEqual({ kind: "none" });
    expect(durationSummary(null)).toEqual({ kind: "none" });
  });
});

describe("effect applier: the copy", () => {
  const source = {
    _id: "eff0000000000001", name: "Blessed", img: "bless.webp", type: "base", disabled: true, transfer: true, sort: 3, folder: null,
    origin: "Compendium.any.spells.Item.item000000000001", start: { time: 5 },
    duration: { value: 60, units: "seconds", expiry: "turnStart", expired: true },
    system: { changes: [{ key: "system.bonuses.abilities.save", value: "1d4" }], origin: { item: "Compendium.any.spells.Item.item000000000001" } },
    statuses: [], flags: { dnd5e: { dependentOn: "Actor.x.ActiveEffect.y", scaling: 0 }, other: { kept: true } }
  };
  const uuid = "Compendium.any.spells.Item.item000000000001.ActiveEffect.eff0000000000001";

  it("is enabled, not a transfer, without origin, marked, and keeps the effect's own duration", () => {
    const data = bareCopy(source, { scope: "mod", uuid, item: "Blessing of Test" });
    expect(data).not.toHaveProperty("_id");
    expect(data).not.toHaveProperty("start");
    expect(data).toMatchObject({ name: "Blessed", disabled: false, transfer: false, origin: null,
      duration: { value: 60, units: "seconds", expiry: "turnStart", expired: false } });
    expect(data.system).not.toHaveProperty("origin");
    expect(data.system.changes).toHaveLength(1);
    expect(data.flags.mod.applied).toEqual({ from: uuid, item: "Blessing of Test" });
    expect(data.flags.dnd5e).toEqual({ scaling: 0 });
    expect(data.flags.other).toEqual({ kept: true });
    expect(data._stats).toEqual({ compendiumSource: uuid });
    expect(source.disabled).toBe(true);   // the source is not touched
  });

  it("takes the chosen duration, and marks a world source as a duplicate", () => {
    const data = bareCopy(source, { scope: "mod", uuid: "Item.a.ActiveEffect.b", duration: durationData("targetEnd") });
    expect(data.duration).toEqual({ value: null, units: "seconds", expiry: "targetEnd", expired: false });
    expect(data._stats).toEqual({ duplicateSource: "Item.a.ActiveEffect.b" });
  });

  it("recognises its own copies", () => {
    const data = bareCopy(source, { scope: "mod", uuid });
    expect(isAppliedCopy(data, "mod")).toBe(true);
    expect(isAppliedCopy(data, "mod", uuid)).toBe(true);
    expect(isAppliedCopy(data, "mod", "other")).toBe(false);
    expect(isAppliedCopy(source, "mod")).toBe(false);
  });
});

describe("effect applier: who receives it", () => {
  it("gives a linked actor once", () => {
    expect(distinctActors([{ token: "t1", actor: "Actor.a" }, { token: "t2", actor: "Actor.a" }, { token: "t3", actor: "Scene.s.Token.t3.Actor.b" },
      { token: "t4", actor: null }])).toEqual([{ token: "t1", actor: "Actor.a" }, { token: "t3", actor: "Scene.s.Token.t3.Actor.b" }]);
  });

  it("skips the immune unless forced", () => {
    const targets = [{ actor: "a", immune: [] }, { actor: "b", immune: ["charmed"] }];
    expect(recipients(targets)).toEqual({ apply: ["a"], skipped: ["b"] });
    expect(recipients(targets, true)).toEqual({ apply: ["a", "b"], skipped: [] });
  });
});

describe("effect applier: bestiaries", () => {
  const BEASTS = { id: "any.beasts", label: "Beasts", source: "Any Bestiary" };
  const creatures = rowsFromActorIndex(BEASTS, [
    { _id: "actor00000000001", name: "Test Griffon", effects: [{ _id: "eff00000000000a1", name: "Keen Sight", img: "k.webp", transfer: true }],
      items: [{ _id: "item0000000000a1", name: "Rend", type: "weapon", effects: [{ _id: "eff00000000000a2", name: "Gripped", img: "g.webp", statuses: ["grappled"] }, { name: "no id" }] },
        { name: "no id" }, { _id: "item0000000000a2", name: "Empty", effects: [] }] },
    { name: "broken" }
  ]);

  it("reads the effects of a creature's items and its own", () => {
    expect(creatures.map(r => r.name)).toEqual(["Keen Sight", "Gripped"]);
    expect(creatures[0]).toMatchObject({ uuid: "Compendium.any.beasts.Actor.actor00000000001.ActiveEffect.eff00000000000a1", kind: "creature", actorName: "Test Griffon", itemName: null, transfer: true });
    expect(creatures[1]).toMatchObject({ uuid: "Compendium.any.beasts.Actor.actor00000000001.Item.item0000000000a1.ActiveEffect.eff00000000000a2", itemName: "Rend",
      actorName: "Test Griffon", source: "Any Bestiary", statuses: ["grappled"] });
    expect(isCreatureKey(creatures[1].key)).toBe(true);
    expect(isCreatureKey("Compendium.any.spells.Item.item000000000001.ActiveEffect.eff0000000000001")).toBe(false);
    expect(isCreatureKey("status:prone")).toBe(false);
  });

  it("lists them only when asked, and finds them by the creature's name", () => {
    const rows = [...rowsFromIndex(SPELLS, ENTRIES), ...creatures];
    expect(filterRows(rows).rows.map(r => r.name)).toEqual(["Blessed", "Held"]);
    expect(filterRows(rows, { creatures: true }).rows.map(r => r.name)).toEqual(["Blessed", "Gripped", "Held"]);
    expect(filterRows(rows, { creatures: true, query: "griffon" }).rows.map(r => r.name)).toEqual(["Gripped"]);
    expect(filterRows(rows, { creatures: true, kind: "creature", passive: true }).rows.map(r => r.name)).toEqual(["Gripped", "Keen Sight"]);
    expect(filterRows(rows, { kind: "creature" }).rows).toEqual([]);
    expect(warningsOf(creatures[0])).toEqual(["passive", "bare"]);
  });
});

describe("effect applier: favourites and recents", () => {
  const rows = [...rowsFromStatuses([{ id: "blinded", name: "Blinded", img: "" }, { id: "prone", name: "Prone", img: "" }]), ...rowsFromIndex(SPELLS, ENTRIES)];
  const blessed = rows.find(r => r.name === "Blessed");
  const held = rows.find(r => r.name === "Held");

  it("adds and removes an effect favourite, never a status", () => {
    let list = toggleEffectFavourite([], blessed);
    expect(list).toEqual([{ key: blessed.key, name: "Blessed", img: "bless.webp", itemName: "Blessing of Test" }]);
    list = toggleEffectFavourite(list, held);
    expect(list.map(e => e.name)).toEqual(["Blessed", "Held"]);
    expect(toggleEffectFavourite(list, blessed, true)).toEqual(list);
    expect(toggleEffectFavourite(list, blessed).map(e => e.name)).toEqual(["Held"]);
    expect(toggleEffectFavourite(list, rows[0])).toEqual(list);
    expect(cleanMemos([null, { key: 3 }, { key: "a", name: "A" }, { key: "a" }, "x"])).toEqual([{ key: "a", name: "A", img: "", itemName: null }]);
  });

  it("keeps the last rows applied, the latest first, each once", () => {
    let list = pushRecent([], blessed);
    list = pushRecent(list, rows[1]);
    list = pushRecent(list, blessed);
    expect(list.map(e => e.name)).toEqual(["Blessed", "Prone"]);
    for ( let i = 0; i < 20; i++ ) list = pushRecent(list, { key: `k${i}`, name: `N${i}` });
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0].key).toBe("k19");
  });

  it("opens on the favourites (statuses, then effects), then the recents that are not favourites", () => {
    const gone = { key: "Compendium.gone.Item.x.ActiveEffect.y", name: "Gone", img: "g.webp", itemName: "Lost Book Spell" };
    const opening = openingRows(rows, { statuses: ["prone", "nope"], effects: [memoOf(blessed), gone],
      recents: [memoOf(held), memoOf(blessed), { key: "Compendium.gone.Item.z.ActiveEffect.w", name: "Also gone" }, memoOf(rows[0])] });
    expect(opening.favourites.map(r => r.name)).toEqual(["Prone", "Blessed", "Gone"]);
    expect(opening.favourites[2]).toMatchObject({ missing: true, itemName: "Lost Book Spell" });
    expect(opening.recents.map(r => r.name)).toEqual(["Held", "Blinded"]);
    expect(opening.keys).toEqual([statusKey("prone"), blessed.key, gone.key]);
    expect(openingRows(rows)).toEqual({ favourites: [], recents: [], keys: [] });
  });

  it("puts the favourites first in a search", () => {
    expect(filterRows(rows, { query: "b" }).rows.map(r => r.name)).toEqual(["Blessed", "Blinded"]);
    expect(filterRows(rows, { query: "b", favourites: [statusKey("blinded")] }).rows.map(r => r.name)).toEqual(["Blinded", "Blessed"]);
  });
});
