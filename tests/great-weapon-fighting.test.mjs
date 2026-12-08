/**
 * §654: Great Weapon Fighting raises the dice written on the weapon's own sheet (its attack activity's damage parts), never the
 * dice another feature or spell adds, nor a part added by an enchantment (left as before, a question for the user).
 */
import { describe, it, expect } from "vitest";
import { minThree, weaponOwnRolls } from "../module/scripts/core/damage/surge.mjs";

const base = { base: true, formula: "1d12", types: ["slashing"] };
const lightning = { formula: "1d4", types: ["lightning"] };
const thunder = { formula: "1d4", types: ["thunder"] };
const roll = (types, extra={}) => ({ parts: ["1d4"], options: { types }, ...extra });

describe("weaponOwnRolls (§654)", () => {
  it("the base die and every extra part of the weapon", () => {
    const rolls = [roll(["slashing"], { base: true }), roll(["lightning"]), roll(["thunder"])];
    expect(weaponOwnRolls([base, lightning, thunder], rolls)).toEqual([0, 1, 2]);
  });

  it("rolls pushed after the weapon's (Hunter's Mark, Sneak Attack, a smite) are not the weapon's", () => {
    const rolls = [roll(["slashing"], { base: true }), roll(["lightning"]), roll(["force"]), roll(["radiant"])];
    expect(weaponOwnRolls([base, lightning], rolls)).toEqual([0, 1]);
  });

  it("a part added by an enchantment is left alone, the rolls after it still line up", () => {
    const fire = { formula: "1d4", types: ["fire"], enchantment: true };
    const rolls = [roll(["slashing"], { base: true }), roll(["fire"]), roll(["thunder"])];
    expect(weaponOwnRolls([base, fire, thunder], rolls)).toEqual([0, 2]);
  });

  it("a part with no formula yields no roll (dnd5e drops it)", () => {
    const empty = { formula: "", types: ["acid"] };
    const rolls = [roll(["slashing"], { base: true }), roll(["thunder"])];
    expect(weaponOwnRolls([base, empty, thunder], rolls)).toEqual([0, 1]);
  });

  it("an untyped extra part matches whatever type its roll got", () => {
    const rolls = [roll(["slashing"], { base: true }), roll(["slashing"])];
    expect(weaponOwnRolls([base, { formula: "1d6", types: [] }], rolls)).toEqual([0, 1]);
  });

  it("parts and rolls that do not line up: null (the caller raises the base roll only)", () => {
    expect(weaponOwnRolls([base, lightning], [roll(["slashing"], { base: true }), roll(["thunder"])])).toBeNull();
    expect(weaponOwnRolls([base, lightning], [roll(["slashing"], { base: true })])).toBeNull();
    expect(weaponOwnRolls([base], [roll(["slashing"])])).toBeNull();
  });

  it("only the part's own formula becomes min3, not the bonuses appended to it", () => {
    const parts = ["1d4", "@mod", "1d6"];
    expect(parts.map((p, i) => (i === 0 ? minThree(p) : p))).toEqual(["1d4min3", "@mod", "1d6"]);
  });
});
