import { describe, it, expect } from "vitest";
import { oldDefaultStep } from "../module/scripts/core/support/world-defaults.mjs";

describe("§713 (#358): the Sneak Attack default for new and existing worlds", () => {
  it("a world never opened asks", () => {
    expect(oldDefaultStep({ settled: false, seen: "", stored: null })).toEqual({ write: false, settle: true });
    expect(oldDefaultStep({ settled: false, seen: undefined, stored: undefined })).toEqual({ write: false, settle: true });
  });
  it("a brand-new world is not mistaken for an old one at its second opening", () => {
    // First opening: welcomeSeen empty, the decision is recorded. Second opening: welcomeSeen filled, the decision is already taken.
    expect(oldDefaultStep({ settled: true, seen: "0.297.0", stored: null })).toEqual({ write: false, settle: false });
  });
  it("a world already in use keeps automatic, written once", () => {
    expect(oldDefaultStep({ settled: false, seen: "0.297.0", stored: null })).toEqual({ write: true, settle: true });
    expect(oldDefaultStep({ settled: true, seen: "0.297.0", stored: "\"auto\"" })).toEqual({ write: false, settle: false });
  });
  it("a stored value is never touched, whichever it is", () => {
    for ( const seen of ["", "0.297.0"] ) {
      for ( const stored of ["\"auto\"", "\"ask\""] ) {
        for ( const settled of [false, true] ) expect(oldDefaultStep({ settled, seen, stored }).write).toBe(false);
      }
    }
  });
});
