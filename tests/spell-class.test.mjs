/**
 * Does a spell count as a spell of a class? The class dnd5e resolves or the source writes; a feat's, species' or background's
 * spell belongs to none; only a spell with no source at all falls back to the class the actor has.
 */
import { describe, it, expect } from "vitest";
import { spellCountsForClass } from "../module/scripts/core/spells/spell-class.mjs";

const base = { cls: "ranger", resolved: "", written: "", actorHasClass: true };

describe("spellCountsForClass", () => {
  it("class:ranger written (or resolved): a Ranger spell, not a Wizard one", () => {
    expect(spellCountsForClass({ ...base, resolved: "ranger", written: "class:ranger" })).toBe(true);
    expect(spellCountsForClass({ ...base, cls: "wizard", resolved: "ranger", written: "class:ranger" })).toBe(false);
  });

  it("a spell granted by a subclass resolves to its class (looked up by the adapter)", () => {
    expect(spellCountsForClass({ ...base, resolved: "ranger", written: "subclass:winter-walker" })).toBe(true);
    expect(spellCountsForClass({ ...base, cls: "cleric", resolved: "ranger", written: "subclass:winter-walker" })).toBe(false);
  });

  it("a spell from a feat, species or background is no class spell, even for an actor who has the class", () => {
    for ( const written of ["feat:magic-initiate", "species:high-elf", "background:acolyte"] ) {
      expect(spellCountsForClass({ ...base, written })).toBe(false);
    }
  });

  it("a spell with no source at all (added by hand) counts for a class the actor has, and only that one", () => {
    expect(spellCountsForClass({ ...base })).toBe(true);
    expect(spellCountsForClass({ ...base, actorHasClass: false })).toBe(false);
  });
});
