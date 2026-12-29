import { describe, it, expect } from "vitest";
import { planPurge } from "../module/scripts/core/table/purge.mjs";

const msgs = (n, extra={}) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, origin: null, open: false, ...(extra[i] ?? {}) }));

describe("planPurge (§58)", () => {
  it("nothing below the threshold, nor with a zero threshold", () => {
    expect(planPurge(msgs(10), { max: 10, keep: 5 })).toEqual([]);
    expect(planPurge(msgs(50), { max: 0, keep: 5 })).toEqual([]);
  });

  it("beyond the threshold, the oldest until only `keep` remain", () => {
    expect(planPurge(msgs(12), { max: 10, keep: 8 })).toEqual(["m0", "m1", "m2", "m3"]);
  });

  it("an open action and its rolls stay", () => {
    const list = msgs(12, { 1: { open: true }, 2: { origin: "m1" } });
    expect(planPurge(list, { max: 10, keep: 8 })).toEqual(["m0", "m3"]);
  });

  it("a deleted card takes its rolls with it, even recent ones", () => {
    const list = msgs(12, { 9: { origin: "m3" } });
    expect(planPurge(list, { max: 10, keep: 8 })).toEqual(["m0", "m1", "m2", "m3", "m9"]);
  });

  it("`keep` bounded by `max`", () => {
    expect(planPurge(msgs(12), { max: 10, keep: 50 })).toEqual(["m0", "m1"]);
  });
});
