/**
 * §727 (#372): the Psychic Blade's content — its own mastery without Weapon Mastery (`ownMastery`) and a throw that spends and leaves
 * nothing (`vanishes`). The keys are flags: `true` or absent.
 */
import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { mergeEntries } from "../module/scripts/core/content/merge.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";

describe("§727 — Psychic Blade: own mastery, vanishes after the attack", () => {
  it("the shipped entry declares both keys and is valid", () => {
    expect(SHIPPED["psychic-blade"]).toEqual({ ownMastery: true, vanishes: true });
    expect(validateEntry(SHIPPED["psychic-blade"])).toEqual([]);
  });

  it("both keys are flags: a mastery name or false is refused", () => {
    expect(validateEntry({ ownMastery: "vex" }).join(" ")).toMatch(/ownMastery: true or absent/);
    expect(validateEntry({ vanishes: false }).join(" ")).toMatch(/vanishes: true or absent/);
  });

  it("the layers merge (module, then world)", () => {
    expect(mergeEntries([{ ownMastery: true }, { vanishes: true }])).toEqual({ ownMastery: true, vanishes: true });
  });
});
