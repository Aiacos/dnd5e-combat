/**
 * §654: Great Weapon Fighting raises the dice written on the weapon's own sheet (its attack activity's damage parts), never the
 * dice another feature or spell adds; a part an enchantment adds only when the weapon enchanted itself (user's decision).
 */
import { describe, it, expect } from "vitest";
import { enchantmentDamagePart, minThree, weaponOwnRolls } from "../module/scripts/core/damage/surge.mjs";

const base = { base: true, formula: "1d12", types: ["slashing"] };
const lightning = { formula: "1d4", types: ["lightning"] };
const thunder = { formula: "1d4", types: ["thunder"] };
const fire = { formula: "1d4", types: ["fire"] };
const cold = { formula: "1d4", types: ["cold"] };
const roll = (types, extra={}) => ({ parts: ["1d4"], options: { types }, ...extra });
const baseRoll = roll(["slashing"], { base: true });

describe("weaponOwnRolls (§654)", () => {
  it("the base die and every extra part written on the weapon", () => {
    const rolls = [baseRoll, roll(["lightning"]), roll(["thunder"])];
    expect(weaponOwnRolls([base, lightning, thunder], rolls, { stored: [lightning, thunder] })).toEqual({ rolls: [0, 1, 2], unknown: 0 });
  });

  it("rolls pushed after the weapon's (Hunter's Mark, Sneak Attack, a smite) are not the weapon's", () => {
    const rolls = [baseRoll, roll(["lightning"]), roll(["force"]), roll(["radiant"])];
    expect(weaponOwnRolls([base, lightning], rolls, { stored: [lightning] })?.rolls).toEqual([0, 1]);
  });

  it("an added part: raised when the weapon enchanted itself, not when a spell did, not when its origin is unknown", () => {
    const rolls = [baseRoll, roll(["thunder"]), roll(["fire"])];
    const parts = [base, thunder, fire];
    expect(weaponOwnRolls(parts, rolls, { stored: [thunder], enchantments: [{ ...fire, self: true }] })).toEqual({ rolls: [0, 1, 2], unknown: 0 });
    expect(weaponOwnRolls(parts, rolls, { stored: [thunder], enchantments: [{ ...fire, self: false }] })).toEqual({ rolls: [0, 1], unknown: 0 });
    expect(weaponOwnRolls(parts, rolls, { stored: [thunder], enchantments: [{ ...fire, self: null }] })).toEqual({ rolls: [0, 1], unknown: 1 });
    expect(weaponOwnRolls(parts, rolls, { stored: [thunder] })).toEqual({ rolls: [0, 1], unknown: 1 });
  });

  it("dnd5e's enchantment mark, when present, wins over a stored part of the same formula", () => {
    const rolls = [baseRoll, roll(["fire"]), roll(["fire"])];
    const parts = [base, fire, { ...fire, enchantment: true }];
    expect(weaponOwnRolls(parts, rolls, { stored: [fire], enchantments: [{ ...fire, self: false }] })).toEqual({ rolls: [0, 1], unknown: 0 });
  });

  it("the same die written on the weapon and added by a spell: the written one is raised, the spell's is not", () => {
    const rolls = [baseRoll, roll(["fire"]), roll(["fire"])];
    expect(weaponOwnRolls([base, fire, fire], rolls, { stored: [fire], enchantments: [{ ...fire, self: false }] })).toEqual({ rolls: [0, 1], unknown: 0 });
  });

  it("two enchantments, each part to its own source", () => {
    const rolls = [baseRoll, roll(["cold"]), roll(["fire"])];
    const enchantments = [{ ...fire, self: true }, { ...cold, self: false }];
    expect(weaponOwnRolls([base, cold, fire], rolls, { enchantments })).toEqual({ rolls: [0, 2], unknown: 0 });
  });

  it("a part with no formula yields no roll (dnd5e drops it)", () => {
    const rolls = [baseRoll, roll(["thunder"])];
    expect(weaponOwnRolls([base, { formula: "", types: ["acid"] }, thunder], rolls, { stored: [thunder] })?.rolls).toEqual([0, 1]);
  });

  it("an untyped extra part matches whatever type its roll got", () => {
    const part = { formula: "1d6", types: [] };
    expect(weaponOwnRolls([base, part], [baseRoll, roll(["slashing"])], { stored: [part] })?.rolls).toEqual([0, 1]);
  });

  it("parts and rolls that do not line up: null (the caller raises the base roll only)", () => {
    expect(weaponOwnRolls([base, lightning], [baseRoll, roll(["thunder"])])).toBeNull();
    expect(weaponOwnRolls([base, lightning], [baseRoll])).toBeNull();
    expect(weaponOwnRolls([base], [roll(["slashing"])])).toBeNull();
  });
});

describe("enchantmentDamagePart (§654)", () => {
  it("reads a part, or a change value, as dnd5e's DamageData writes its formula", () => {
    expect(enchantmentDamagePart(JSON.stringify({ number: 1, denomination: 4, types: ["fire"] }))).toEqual({ formula: "1d4", types: ["fire"] });
    expect(enchantmentDamagePart({ number: 2, denomination: 6, bonus: "1", types: ["cold"] })).toEqual({ formula: "2d6 + 1", types: ["cold"] });
    expect(enchantmentDamagePart({ number: 1, denomination: 8, modifiers: ["r1"], types: [] })).toEqual({ formula: "1d8r1", types: [] });
    expect(enchantmentDamagePart({ custom: { enabled: true, formula: "1d8 + 2" }, modifiers: ["r1"], types: ["radiant"] }))
      .toEqual({ formula: "1d8r1 + 2", types: ["radiant"] });
    expect(enchantmentDamagePart('[["1d4", "lightning"]]')).toEqual({ formula: "1d4", types: ["lightning"] });
    expect(enchantmentDamagePart("not json")).toBeNull();
    expect(enchantmentDamagePart({ types: ["fire"] })).toBeNull();
  });
});

describe("min3 (§654)", () => {
  it("only the part's own formula becomes min3, not the bonuses appended to it", () => {
    const parts = ["1d4", "@mod", "1d6"];
    expect(parts.map((p, i) => (i === 0 ? minThree(p) : p))).toEqual(["1d4min3", "@mod", "1d6"]);
  });
});
