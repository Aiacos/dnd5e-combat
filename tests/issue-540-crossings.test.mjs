/** #540: what names an Opportunity Attack already offered on a path: the crossings of the reach still ahead (`crossingsLeft`). */
import { describe, it, expect } from "vitest";
import { crossingsLeft } from "../module/scripts/core/engine/reaction.mjs";

describe("crossings of a reach left on a path", () => {
  it("the same when the core adds points to the path, and as long as the crossing is ahead", () => {
    expect(crossingsLeft([5, 5, 10, 15], 5)).toBe(1);
    expect(crossingsLeft([5, 5, 5, 10, 10, 15, 15], 5)).toBe(1);
    expect(crossingsLeft([5, 10, 15], 5)).toBe(1);
  });
  it("opposites: once it is behind; two leavings of the same reach, even from the same square", () => {
    expect(crossingsLeft([10, 15], 5)).toBe(0);
    expect(crossingsLeft([5, 10, 5, 10], 5)).toBe(2);
    expect(crossingsLeft([10, 5, 10], 5)).toBe(1);
  });
  it("entering is counted apart", () => {
    expect(crossingsLeft([10, 5, 10, 5], 5, { entering: true })).toBe(2);
    expect(crossingsLeft([5, 10], 5, { entering: true })).toBe(0);
  });
});
