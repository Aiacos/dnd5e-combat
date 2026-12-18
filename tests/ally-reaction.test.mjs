import { describe, it, expect } from "vitest";
import { validateAlly, allyPlan, destinationVerdict } from "../module/scripts/core/items/ally-reaction.mjs";

const offers = { nS98WvyYTL92hQqQ: "self" };
const ok = { activity: "nS98WvyYTL92hQqQ", teleport: { distance: 30, units: "ft" }, ends: "bearerTurnStart" };
const errs = v => validateAlly(v, offers, "x");

describe("ally Reaction window: pure rules", () => {
  it("validates a well-formed rule and refuses malformed ones", () => {
    expect(errs(ok)).toEqual([]);
    expect(errs({ ...ok, activity: "AAAAAAAAAAAAAAAA" }).length).toBeGreaterThan(0);
    expect(errs({ ...ok, teleport: { distance: 0, units: "ft" } }).length).toBeGreaterThan(0);
    expect(errs({ ...ok, ends: "never" }).length).toBeGreaterThan(0);
  });
  it("asks the player, or the GM for a GM-played creature, and only when it can react", () => {
    const base = { recipient: true, inCombat: true, hasReaction: true, blocked: false, controller: "player" };
    expect(allyPlan(base)).toEqual({ ask: "player" });
    expect(allyPlan({ ...base, controller: "gm" })).toEqual({ ask: "gm" });
    expect(allyPlan({ ...base, hasReaction: false }).skip).toBe("noReaction");
    expect(allyPlan({ ...base, blocked: true }).skip).toBe("noReaction");
    expect(allyPlan({ ...base, controller: "absent" }).skip).toBe("absent");
    expect(allyPlan({ ...base, inCombat: false }).skip).toBe("noCombat");
    expect(allyPlan({ ...base, recipient: false }).skip).toBe("notRecipient");
  });
  it("holds the chosen space to the rule unless forced", () => {
    expect(destinationVerdict({ distance: 30, limit: 30, occupied: false, forced: false })).toBe("ok");
    expect(destinationVerdict({ distance: 31, limit: 30, occupied: false, forced: false })).toBe("far");
    expect(destinationVerdict({ distance: 10, limit: 30, occupied: true, forced: false })).toBe("occupied");
    expect(destinationVerdict({ distance: 99, limit: 30, occupied: true, forced: true })).toBe("forced");
  });
});
