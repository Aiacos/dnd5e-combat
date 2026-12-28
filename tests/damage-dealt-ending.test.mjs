import { describe, expect, it } from "vitest";
import { hurtByOther } from "../module/scripts/core/effects/endings.mjs";

describe("Core#487: damage really dealt to another creature", () => {
  const hp = (value, temp=0, failures=undefined) => ({ value, temp, ...(failures === undefined ? {} : { failures }) });
  const entry = (before, after, token="foe") => ({ token, before, after });
  it("a wound counts, on Hit Points or temporary Hit Points", () => {
    expect(hurtByOther([entry(hp(10), hp(4))], "me")).toEqual(["foe"]);
    expect(hurtByOther([entry(hp(10, 5), hp(10, 2))], "me")).toEqual(["foe"]);
  });
  it("nothing dealt does not: immunity, healing, a miss, a target that is gone", () => {
    expect(hurtByOther([entry(hp(10), hp(10))], "me")).toEqual([]);
    expect(hurtByOther([entry(hp(4), hp(10))], "me")).toEqual([]);
    expect(hurtByOther([entry(null, null), null], "me")).toEqual([]);
    expect(hurtByOther(undefined)).toEqual([]);
  });
  it("damage to oneself does not, unless another creature is hurt too", () => {
    const own = entry(hp(10), hp(4), "me");
    expect(hurtByOther([own], "me")).toEqual([]);
    expect(hurtByOther([own, entry(hp(10), hp(9))], "me")).toEqual(["foe"]);
  });
  it("a creature already at 0 is hurt by the death saving throw failure it takes", () => {
    expect(hurtByOther([entry(hp(0, 0, 0), hp(0, 0, 2))], "me")).toEqual(["foe"]);
    expect(hurtByOther([entry(hp(0, 0, 1), hp(0, 0, 1))], "me")).toEqual([]);
  });
});
