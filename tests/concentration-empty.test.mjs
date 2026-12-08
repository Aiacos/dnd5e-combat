import { describe, expect, it } from "vitest";
import { asksEmptyConcentration } from "../module/scripts/core/spells/concentration.mjs";

describe("§627: a concentration left with nothing to sustain", () => {
  it("asks when nothing is held any more", () => {
    expect(asksEmptyConcentration({})).toBe(true);
    expect(asksEmptyConcentration({ dependents: 0, regions: 0, summons: 0, traces: 0 })).toBe(true);
  });
  it("does not ask while another bearer, an area, a summoned creature or a trace remains", () => {
    expect(asksEmptyConcentration({ dependents: 1 })).toBe(false);
    expect(asksEmptyConcentration({ regions: 1 })).toBe(false);
    expect(asksEmptyConcentration({ summons: 2 })).toBe(false);
    expect(asksEmptyConcentration({ traces: 1 })).toBe(false);
  });
  it("does not ask for a spell whose mark can be moved without a slot", () => {
    expect(asksEmptyConcentration({ followUp: true })).toBe(false);
  });
  it("does not ask when the concentration itself is running out", () => {
    expect(asksEmptyConcentration({ expired: true })).toBe(false);
  });
});
