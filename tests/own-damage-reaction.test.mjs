import { describe, it, expect } from "vitest";
import { againstOthers } from "../module/scripts/core/engine/reaction.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";
import { stepsOf } from "../module/scripts/core/engine/triggers.mjs";

describe("issue #533: Reactions to one's own damage", () => {
  const rebuke = { name: "Rebuke", targetSource: true };
  const absorb = { name: "Absorb", targetSource: false };
  it("own damage: nothing turned against the source, the protective ones stay", () => {
    expect(againstOthers([rebuke, absorb], true)).toEqual([absorb]);
  });
  it("opposite: dealt by another creature, everything stays", () => {
    expect(againstOthers([rebuke, absorb], false)).toEqual([rebuke, absorb]);
  });

  // The delivered reactions to damage, sorted by what their use targets: a new one declares on which side it falls.
  it("the shipped ones: ripostes go, protections and escapes stay", () => {
    const uses = Object.entries(SHIPPED).flatMap(([id, entry]) => (entry.triggers ?? []).filter(t => [t.on].flat().includes("isDamaged"))
      .flatMap(t => stepsOf(t, "use").map(step => ({ id, targetSource: step.target === "source" }))));
    const kept = new Set(againstOthers(uses, true).map(u => u.id));
    for ( const id of ["hellish-rebuke", "retaliation", "sword-of-answering", "boon-of-energy-resistance", "wrath-of-the-wild", "storms-thunder", "fount-of-moonlight"] ) {
      expect(uses.some(u => u.id === id), id).toBe(true);
      expect(kept.has(id), id).toBe(false);
    }
    expect(kept.has("absorb-elements")).toBe(true);
  });
});
