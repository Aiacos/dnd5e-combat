import { describe, it, expect } from "vitest";
import { holds } from "../module/scripts/core/engine/triggers.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";

/**
 * Core#358 step 1: on a weapon hit, the attacker chooses the type of four features' extra damage, and whether the optional ones are
 * used. The window and the timer are played by the scenario `choix-type-arme`; here, what the shipped content declares.
 */
const damageOf = d => d.do.find(s => s.type === "damage");

describe("Core#358: weapon hit extra damage, type and use chosen by the attacker", () => {
  it("Divine Fury: automatic (no ask), its type chosen — radiant first, then necrotic", () => {
    const [d] = SHIPPED["divine-fury"].triggers;
    expect(d.ask).toBeUndefined();
    expect(d.oncePerTurn).toBe(true);
    expect(damageOf(d).damageType).toEqual(["radiant", "necrotic"]);
  });

  it("Divine Strike: optional, once per turn on the cleric's own turn, radiant first, then necrotic", () => {
    const facts = ownTurn => ({ "activity.isWeapon": () => true, "source.onOwnTurn": want => (want === ownTurn),
      "source.hasFeature": () => false, "source.hasClassFeature": () => false });
    for ( const d of SHIPPED["blessed-strikes"].triggers ) {
      expect(d.ask).toBe(true);
      expect(d.oncePerTurn).toBe(true);
      expect(damageOf(d).damageType).toEqual(["radiant", "necrotic"]);
    }
    const [basic] = SHIPPED["blessed-strikes"].triggers;
    expect(holds(basic.if, facts(true))).toBe(true);
    expect(holds(basic.if, facts(false))).toBe(false);
  });

  it("Lifedrinker: optional, once per turn on any turn, necrotic first, then psychic, radiant", () => {
    const [d] = SHIPPED.lifedrinker.triggers;
    expect(d.ask).toBe(true);
    expect(d.oncePerTurn).toBe(true);
    expect(JSON.stringify(d.if)).not.toContain("onOwnTurn");
    expect(damageOf(d).damageType).toEqual(["necrotic", "psychic", "radiant"]);
  });

  it("none of the four spends a use: the On hit window ticks the optional ones in advance", () => {
    for ( const id of ["blessed-strikes", "elemental-fury", "lifedrinker"] ) {
      for ( const d of SHIPPED[id].triggers ) expect(d.ask?.uses).toBeUndefined();
    }
  });
});
