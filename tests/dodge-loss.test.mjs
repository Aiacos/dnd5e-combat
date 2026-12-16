/**
 * §728 (#395): the Dodge action ends early — its benefits are lost while the creature has the Incapacitated condition or a Speed of 0.
 */
import { describe, it, expect } from "vitest";
import { dodgeLost } from "../module/scripts/core/turn/dodge.mjs";

const speeds = (walk, more={}) => ({ walk, burrow: 0, climb: 0, fly: 0, swim: 0, ...more });

describe("§728 — Dodge lost while Incapacitated or at Speed 0", () => {
  it("Incapacitated, and the conditions that carry it", () => {
    for ( const s of ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"] ) {
      expect(dodgeLost({ statuses: [s], speeds: speeds(30) }), s).toBe("incapacitated");
    }
  });

  it("Speed 0: Grappled, Restrained, or every speed at 0 (an effect, or by nature)", () => {
    expect(dodgeLost({ statuses: ["grappled"], speeds: speeds(30) })).toBe("speedZero");
    expect(dodgeLost({ statuses: new Set(["restrained"]) })).toBe("speedZero");
    expect(dodgeLost({ statuses: [], speeds: speeds(0) })).toBe("speedZero");
  });

  it("contraries: walk 5, a fly speed only, Prone, no speed data", () => {
    expect(dodgeLost({ statuses: [], speeds: speeds(5) })).toBeNull();
    expect(dodgeLost({ statuses: [], speeds: speeds(0, { fly: 60 }) })).toBeNull();
    expect(dodgeLost({ statuses: ["prone", "dodging"], speeds: speeds(30) })).toBeNull();
    expect(dodgeLost({ statuses: [], speeds: null })).toBeNull();
    expect(dodgeLost()).toBeNull();
  });
});
