import { describe, it, expect } from "vitest";
import { unarmedLast } from "../module/scripts/core/engine/reaction.mjs";

// #466: the weapon of a reaction attack, picked by the player.
describe("#466: the weapon window of a reaction attack", () => {
  const bare = a => a.startsWith("unarmed");
  it("puts the Unarmed Strike last, the weapons keep the inventory's order", () => {
    expect(unarmedLast(["unarmed", "sword", "dagger"], bare)).toEqual(["sword", "dagger", "unarmed"]);
    expect(unarmedLast(["sword", "unarmed", "dagger"], bare)).toEqual(["sword", "dagger", "unarmed"]);
  });
  it("changes nothing without an Unarmed Strike, or with it alone, and leaves the given list as it is", () => {
    const given = ["unarmed", "sword"];
    unarmedLast(given, bare);
    expect(given).toEqual(["unarmed", "sword"]);
    expect(unarmedLast(["sword", "dagger"], bare)).toEqual(["sword", "dagger"]);
    expect(unarmedLast(["unarmed"], bare)).toEqual(["unarmed"]);
    expect(unarmedLast([], bare)).toEqual([]);
  });
});
