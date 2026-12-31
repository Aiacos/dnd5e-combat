// #532 (owner's decision of 2026-12-30): the Concentration a cast replaces ends only when that cast is really applied.
import { describe, it, expect } from "vitest";
import { createFormerKeeper, keepsFormer } from "../module/scripts/core/spells/former-concentration.mjs";

describe("which paid uses keep the Concentration they replace (#532)", () => {
  const replaces = { replaces: true };

  it("a summon to place, a teleportation to aim, a roll window to come: kept", () => {
    expect(keepsFormer({ ...replaces, places: true })).toBe(true);
    expect(keepsFormer({ ...replaces, teleports: true })).toBe(true);
    expect(keepsFormer({ ...replaces, rollWindow: true })).toBe(true);
  });

  it("a use that asks nothing after its payment: dnd5e ends the former Concentration as before", () => {
    expect(keepsFormer(replaces)).toBe(false);
    expect(keepsFormer({ ...replaces, places: false, teleports: false, rollWindow: false })).toBe(false);
  });

  it("a recast of the spell already held keeps nothing: its two Concentrations could not be told apart", () => {
    expect(keepsFormer({ replaces: true, sameSpell: true, places: true })).toBe(false);
    expect(keepsFormer({ replaces: true, sameSpell: true, teleports: true, rollWindow: true })).toBe(false);
    expect(keepsFormer({ replaces: true, sameSpell: false, places: true })).toBe(true);
  });

  it("a use that replaces no Concentration keeps nothing, whatever it asks", () => {
    expect(keepsFormer({ places: true, teleports: true, rollWindow: true })).toBe(false);
    expect(keepsFormer()).toBe(false);
  });
});

describe("the keeper of a former Concentration (#532)", () => {
  it("refuses once the end dnd5e asks, and gives the effect back to end when the use is applied", () => {
    const keeper = createFormerKeeper();
    expect(keeper.arm("mage", "summon", "fog")).toBe(null);
    expect(keeper.keptBy("mage")).toBe("summon");
    expect(keeper.refuses("mage", "fog")).toBe(true);
    expect(keeper.refuses("mage", "fog")).toBe(false);   // a save failed meanwhile, the player's button: it ends
    expect(keeper.settle("mage", "summon", true)).toBe("fog");
    expect(keeper.keptBy("mage")).toBe(null);
    expect(keeper.refuses("mage", "fog")).toBe(false);
  });

  it("given up: nothing to end, the former Concentration stays", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    expect(keeper.refuses("mage", "fog")).toBe(true);
    expect(keeper.settle("mage", "summon", false)).toBe(null);
    expect(keeper.keptBy("mage")).toBe(null);
  });

  it("refuses only the effect the armed use replaces, only for its caster", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    expect(keeper.refuses("mage", "bless")).toBe(false);
    expect(keeper.refuses("cleric", "fog")).toBe(false);
    expect(keeper.refuses("mage", "fog")).toBe(true);
  });

  it("with nothing armed, nothing is refused and nothing is settled", () => {
    const keeper = createFormerKeeper();
    expect(keeper.refuses("mage", "fog")).toBe(false);
    expect(keeper.settle("mage", "summon", true)).toBe(null);
    expect(keeper.keptBy("mage")).toBe(null);
  });

  it("applied before dnd5e asked the end (it never did): nothing to end here", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    expect(keeper.settle("mage", "summon", true)).toBe(null);
  });

  it("another use settles nothing of the armed one", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    keeper.refuses("mage", "fog");
    expect(keeper.settle("mage", "fireball", true)).toBe(null);
    expect(keeper.keptBy("mage")).toBe("summon");
    expect(keeper.settle("mage", "summon", true)).toBe("fog");
  });

  it("a new use of the same caster over one nobody settled: that one is taken as applied", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    keeper.refuses("mage", "fog");
    expect(keeper.arm("mage", "bolt", "beast")).toBe("fog");
    expect(keeper.keptBy("mage")).toBe("bolt");
    expect(keeper.refuses("mage", "beast")).toBe(true);
    expect(keeper.settle("mage", "bolt", false)).toBe(null);
  });

  it("a new use over one whose end dnd5e never asked: nothing to end", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    expect(keeper.arm("mage", "bolt", "beast")).toBe(null);
  });

  it("two casters do not mix", () => {
    const keeper = createFormerKeeper();
    keeper.arm("mage", "summon", "fog");
    keeper.arm("cleric", "bolt", "bless");
    expect(keeper.refuses("cleric", "bless")).toBe(true);
    expect(keeper.refuses("mage", "fog")).toBe(true);
    expect(keeper.settle("cleric", "bolt", false)).toBe(null);
    expect(keeper.settle("mage", "summon", true)).toBe("fog");
  });

  it("an incomplete arming keeps nothing", () => {
    const keeper = createFormerKeeper();
    expect(keeper.arm("mage", "summon", null)).toBe(null);
    expect(keeper.keptBy("mage")).toBe(null);
  });
});
