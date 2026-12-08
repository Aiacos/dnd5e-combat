/**
 * §601: what the feature sweep (tools/lib/balayage.mjs) cannot play on the arena's Lanceur, an NPC with no class — an activity behind a
 * class level gate, a die rolled from a class scale. Invented items, shaped like dnd5e's.
 */
import { describe, it, expect } from "vitest";
import { classesOf, relevantLevel, classesMissing } from "../tools/lib/balayage.mjs";
import { hiddenAtLevel } from "../module/scripts/core/engine/level-gate.mjs";

const fighter = [
  { type: "class", system: { identifier: "fighter", levels: 7 } },
  { type: "subclass", system: { identifier: "battle-master" } },
  { type: "feat", system: { identifier: "second-wind" } }
];

describe("§601: sweep, class levels and scales of the caster", () => {
  it("a classless NPC has level 0 everywhere and no scale", () => {
    const none = classesOf([{ type: "weapon", system: { identifier: "scimitar" } }]);
    expect(relevantLevel("warlock", none)).toBe(0);
    expect(relevantLevel("", none)).toBe(0);
    expect(classesMissing("@scale.battle-master.superiority.die", none)).toEqual(["battle-master"]);
  });
  it("a gated activity is hidden below its level, shown at it", () => {
    const none = classesOf([]);
    expect(hiddenAtLevel({ min: 6, max: null }, relevantLevel("warlock", none))).toBe(true);
    const warlock = classesOf([{ type: "class", system: { identifier: "warlock", levels: 6 } }]);
    expect(hiddenAtLevel({ min: 6, max: null }, relevantLevel("warlock", warlock))).toBe(false);
    expect(hiddenAtLevel({ min: null, max: null }, 0)).toBe(false);
  });
  it("a subclass counts for its scale, not for the character level", () => {
    const c = classesOf(fighter);
    expect(relevantLevel("", c)).toBe(7);
    expect(relevantLevel("fighter", c)).toBe(7);
    expect(classesMissing("@scale.battle-master.superiority.die", c)).toEqual([]);
    expect(classesMissing("1d4 + @classes.druid.levels", c)).toEqual(["druid"]);
    expect(classesMissing("1d8", c)).toEqual([]);
  });
});
