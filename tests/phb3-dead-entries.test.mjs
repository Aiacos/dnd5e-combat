/**
 * §601: seven shipped entries that only named Player's Handbook 2.2.0 activities and effects were removed. On the 3.0.0 items they
 * matched nothing; what they automated is carried by another entry, or by dnd5e itself. These tests keep them out and check that
 * the entries taking over are still shipped.
 */
import { describe, it, expect } from "vitest";
import { SHIPPED, CONTENT } from "../module/scripts/content/index.mjs";
import { ROLES as SHIPPED_ROLES } from "../module/scripts/content/roles.mjs";

describe("§601: Player's Handbook 2.2.0 entries removed", () => {
  it("no aura is declared for the four spells whose aura dnd5e now holds", () => {
    for ( const id of ["crusaders-mantle", "aura-of-life", "aura-of-purity", "circle-of-power"] ) expect(SHIPPED[id]?.aura, id).toBeUndefined();
  });
  it("Aura of Life keeps its start-of-turn rule, and has no role fallback left", () => {
    // The rule reads the item the effect comes from, so it holds on the effect dnd5e's behavior applies.
    expect(CONTENT["aura-of-life"].triggers.some(t => (t.on === "startOfTurn") && (t.via === "effect"))).toBe(true);
    expect(SHIPPED_ROLES["aura-of-life"]).toBeUndefined();
  });
  it("Aura of Purity and Circle of Power keep their save rules", () => {
    expect(CONTENT["aura-of-purity"].saveAdvantage).toContain("poisoned");
    expect(CONTENT["circle-of-power"]).toMatchObject({ saveAdvantage: ["magic"], magicEvasion: true });
  });
  it("Misty Escape, Full of Stars and Stormborn have no entry, and no role fallback", () => {
    for ( const id of ["crusaders-mantle", "misty-escape", "full-of-stars", "stormborn"] ) {
      expect(SHIPPED[id], id).toBeUndefined();
      expect(SHIPPED_ROLES[id], id).toBeUndefined();
    }
  });
  it("the entries that took over are shipped", () => {
    // Misty Escape's options and reaction: Steps of the Fey (Archfey 3/6).
    expect(CONTENT["steps-of-the-fey"].triggers.some(t => (t.on === "isDamaged") && t.do.some(s => s.activity === "Z2DMzP2QpvVjNVLY"))).toBe(true);
    // Stormborn's "Another" activity: Wrath of the Sea.
    expect(CONTENT["wrath-of-the-sea"].pickTargets.after).toHaveProperty("ituofBRxXKLI7wNW");
  });
});
