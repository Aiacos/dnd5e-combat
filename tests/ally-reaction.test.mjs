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
  it("decides on the GM's own reasons, never on the client's forced flag", () => {
    const base = { finite: true, inScene: true, reasons: [], forced: false };
    expect(destinationVerdict(base)).toBe("ok");
    expect(destinationVerdict({ ...base, forced: true })).toBe("ok");                         // forced with nothing wrong: plain
    expect(destinationVerdict({ ...base, reasons: ["too far"] })).toBe("refused");
    expect(destinationVerdict({ ...base, reasons: ["too far"], forced: true })).toBe("forced"); // the GM writes the line
    expect(destinationVerdict({ ...base, inScene: false, forced: true, reasons: ["x"] })).toBe("invalid");
    expect(destinationVerdict({ ...base, finite: false, forced: true })).toBe("invalid");
  });
});
