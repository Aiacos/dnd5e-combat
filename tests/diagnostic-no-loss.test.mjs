/** A diagnostic repair never makes a sheet lose anything (issue #456 follow-up): the pure rules of core/diagnostic/no-loss.mjs. */
import { describe, it, expect } from "vitest";
import { missingCitedIds, midiItemAction, rebuiltWithEffects, rebuildBlockers, favoritesOf, withFavorites }
  from "../module/scripts/core/diagnostic/no-loss.mjs";

describe("clean-midi: nothing is replaced unless the GM asks", () => {
  it("an item with an official version is cleaned in place, the option offered", () => {
    expect(midiItemAction({ official: true, custom: false, byHand: false, replace: false })).toBe("offer");
  });
  it("replaced only with the option", () => {
    expect(midiItemAction({ official: true, custom: false, byHand: false, replace: true })).toBe("replace");
  });
  it("never replaced: no official version, campaign item, item whose state lives in its advancements — option or not", () => {
    for ( const replace of [false, true] ) {
      expect(midiItemAction({ official: false, custom: false, byHand: false, replace })).toBe("clean");
      expect(midiItemAction({ official: true, custom: true, byHand: false, replace })).toBe("clean");
      expect(midiItemAction({ official: true, custom: false, byHand: true, replace })).toBe("clean");
    }
  });
});

describe("ids the automation cites and the item lacks", () => {
  const entry = { activity: "abcdefgh12345678", effect: "efct000000000001", name: "Some Longer Name" };
  it("with an official item: only its ids count", () => {
    const reference = new Set(["abcdefgh12345678", "efct000000000001"]);
    expect(missingCitedIds(entry, new Set(["efct000000000001"]), reference)).toEqual(["abcdefgh12345678"]);
    expect(missingCitedIds(entry, reference, reference)).toEqual([]);
  });
  it("without an official item: ids with a digit", () => {
    expect(missingCitedIds({ a: "abcdefghijklmnop", b: "abcdefgh12345678" }, new Set(), null)).toEqual(["abcdefgh12345678"]);
  });
  it("no entry: nothing", () => {
    expect(missingCitedIds(null, new Set(), null)).toEqual([]);
  });
});

describe("item-effects: the rebuilt item keeps everything", () => {
  const source = {
    _id: "item000000000001", name: "Hand-named ammunition", folder: "fold000000000001", sort: 300000, ownership: { default: 2 },
    system: { quantity: 17, equipped: true, attuned: true, identified: false, uses: { spent: 2 }, magicalBonus: 1, container: "bag0000000000001",
      description: { value: "<p>Edited by hand</p>" }, price: { value: 99, denomination: "gp" } },
    flags: { dnd5e: { riders: { activity: ["x"] } }, other: { kept: true } }, effects: []
  };
  const effects = [{ _id: "ench000000000001", type: "enchantment", name: "Enchantment" }];

  it("same id and every field of the item, the reference's effects added", () => {
    const data = rebuiltWithEffects(source, effects);
    expect(data).toEqual({ ...source, effects });
    expect(data.effects).not.toBe(effects);
    expect(source.effects).toEqual([]);
  });
  it("an effect the item already has is not added twice", () => {
    const data = rebuiltWithEffects({ ...source, effects: [{ _id: "ench000000000001", name: "Own" }] }, effects);
    expect(data.effects).toEqual([{ _id: "ench000000000001", name: "Own" }]);
  });
  it("not rebuilt while it holds a concentration or caches spells", () => {
    expect(rebuildBlockers({})).toEqual([]);
    expect(rebuildBlockers({ concentration: true })).toEqual(["concentration"]);
    expect(rebuildBlockers({ castSpells: 2 })).toEqual(["castSpells"]);
    expect(rebuildBlockers({ concentration: true, castSpells: 1 })).toEqual(["concentration", "castSpells"]);
  });
});

describe("favourites cleared by dnd5e are put back", () => {
  const favorites = [{ type: "item", id: ".Item.aaaaaaaaaaaaaaaa", sort: 100 }, { type: "activity", id: ".Item.aaaaaaaaaaaaaaaa.Activity.bbbbbbbbbbbbbbbb", sort: 200 },
    { type: "item", id: ".Item.cccccccccccccccc", sort: 300 }];
  it("only the item's own entry (dnd5e keeps its activities' entries)", () => {
    expect(favoritesOf(favorites, "aaaaaaaaaaaaaaaa")).toEqual([favorites[0]]);
    expect(favoritesOf(undefined, "aaaaaaaaaaaaaaaa")).toEqual([]);
  });
  it("put back with its sort, nothing when nothing is missing", () => {
    const cleared = favorites.slice(1);
    expect(withFavorites(cleared, [favorites[0]])).toEqual([...cleared, favorites[0]]);
    expect(withFavorites(favorites, [favorites[0]])).toBeNull();
    expect(withFavorites(favorites, [])).toBeNull();
  });
});
