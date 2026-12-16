/** Issue #456: the world diagnostic never replaces an item whose state lives in its advancements (class levels, choices). */
import { describe, it, expect } from "vitest";
import { replaceable, recordedChoices } from "../module/scripts/core/diagnostic/replaceable.mjs";

const item = (type, advancement={}) => ({ type, system: { advancement } });
const adv = (id, type, value) => ({ [id]: { _id: id, type, value } });

describe("issue #456: replaceable item (world diagnostic)", () => {
  it("class, subclass, background, race: never", () => {
    for ( const type of ["class", "subclass", "background", "race"] ) {
      expect(replaceable(item(type), item(type))).toBe(false);
    }
  });

  it("a feat with advancements, on the sheet or in its official version: no", () => {
    const withAdv = item("feat", adv("a1", "Trait", {}));
    expect(replaceable(withAdv, item("feat"))).toBe(false);
    expect(replaceable(item("feat"), withAdv)).toBe(false);
  });

  it("a plain weapon, spell, or feat without advancement: yes", () => {
    for ( const type of ["weapon", "spell", "feat"] ) expect(replaceable(item(type), item(type))).toBe(true);
  });
});

describe("issue #456: choices recorded in advancements (phb3-items)", () => {
  it("chosen traits, granted items, hit points: choices", () => {
    const own = item("feat", { ...adv("t", "Trait", { chosen: ["skills:ath"] }), ...adv("g", "ItemGrant", { added: { abc: "uuid" } }),
      ...adv("h", "HitPoints", { 1: "max" }) });
    const ref = item("feat", { ...adv("t", "Trait", {}), ...adv("g", "ItemGrant", {}), ...adv("h", "HitPoints", {}) });
    expect(recordedChoices(own, ref).sort()).toEqual(["g", "h", "t"]);
  });

  it("empty values and defaults the reference carries too: no choice", () => {
    const own = item("feat", { ...adv("t", "Trait", { chosen: [] }), ...adv("s", "AbilityScoreImprovement", { type: "asi" }) });
    const ref = item("feat", { ...adv("t", "Trait", {}), ...adv("s", "AbilityScoreImprovement", { type: "asi" }) });
    expect(recordedChoices(own, ref)).toEqual([]);
    expect(recordedChoices(item("spell"), item("spell"))).toEqual([]);
  });
});
