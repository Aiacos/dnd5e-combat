import { describe, it, expect } from "vitest";
import { effectsBeforeDamage, presentAtSaveStart, effectBreakMoments } from "../module/scripts/core/effects/conditions.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

// Discord (Fanarie, 2026-12-06): a concentrating target fails its save against Mind Sliver; the Concentration save the damage asks for
// is its next saving throw — it must carry the −1d4 and consume the effect.
describe("Mind Sliver against a concentrating target", () => {
  it("Mind Sliver's effect ends on the next saving throw", () => {
    expect(effectBreakMoments(CONTENT["mind-sliver"])).toContain("save");
  });

  it("its effect is placed before the damage, so the Concentration save sees it", () => {
    expect(effectsBeforeDamage(CONTENT["mind-sliver"])).toBe(true);
  });

  it("effects placed before the damage: effectsFirst, breaksOn save, breaksOnActivity save", () => {
    expect(effectsBeforeDamage({ effectsFirst: true })).toBe(true);
    expect(effectsBeforeDamage({ breaksOn: ["save"] })).toBe(true);
    expect(effectsBeforeDamage({ breaksOnActivity: { abc: ["attack"], def: ["save"] } })).toBe(true);
  });

  it("other effects keep their place after the damage", () => {
    expect(effectsBeforeDamage(null)).toBe(false);
    expect(effectsBeforeDamage({})).toBe(false);
    expect(effectsBeforeDamage({ breaksOn: ["attack", "damage", "spell"] })).toBe(false);
    expect(effectsBeforeDamage({ breaksOnActivity: { abc: ["attack"] } })).toBe(false);
    expect(effectsBeforeDamage({ effectsFirst: false })).toBe(false);
  });
});

describe("a saving throw consumes the effects present when it began", () => {
  it("an effect present at the start of the save ends (the Concentration save after the damage)", () => {
    expect(presentAtSaveStart("sliver", new Set(["sliver", "bless"]))).toBe(true);
  });

  it("the effect the save itself places does not end (Mind Sliver's own Intelligence save)", () => {
    expect(presentAtSaveStart("sliver", new Set(["bless"]))).toBe(false);
  });

  it("no clock involved: an effect created a moment before the save still counts", () => {
    // The old test compared the server's createdTime with the client's Date.now(); a client clock behind the server kept the effect.
    const present = new Set(["sliver"]);
    expect(presentAtSaveStart("sliver", present)).toBe(true);
  });

  it("nothing read at the start: every effect counts", () => {
    expect(presentAtSaveStart("sliver", null)).toBe(true);
  });
});
