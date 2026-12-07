/**
 * logQuiet (quiet.mjs, wave B of the structure audit, 2026-12-07): a swallowed error is recorded on this client without a word —
 * nothing in the console, the same value as the old silent catch — and the debugger lists it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_LIMIT, clearQuiet, logQuiet, quietErrors, quietOr, quietTotal } from "../module/scripts/quiet.mjs";

describe("logQuiet", () => {
  let spies;
  beforeEach(() => {
    clearQuiet();
    spies = ["log", "info", "warn", "error", "debug"].map(name => vi.spyOn(console, name).mockImplementation(() => {}));
  });
  afterEach(() => {
    for ( const spy of spies ) {
      expect(spy, `console.${spy.getMockName()} stays silent`).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it("records the error and resolves to null, like the old `.catch(() => null)`", async () => {
    const value = await Promise.reject(new Error("flag not written")).catch(logQuiet);
    expect(value).toBeNull();
    const [group] = quietErrors();
    expect(group).toMatchObject({ kind: "quiet", module: "dnd5e-combat", count: 1 });
    expect(group.message).toContain("flag not written");
    expect(group.stack.length).toBeGreaterThan(0);
  });

  it("groups the same failure and counts it", () => {
    const fail = () => new Error("same failure");
    for ( let i = 0; i < 3; i++ ) logQuiet(fail());
    logQuiet(new Error("another one"));
    expect(quietErrors()).toHaveLength(2);
    expect(quietTotal()).toBe(4);
    expect(quietErrors().find(g => g.message.includes("same failure")).count).toBe(3);
  });

  it("takes anything a promise can reject with, and never throws", () => {
    expect(() => logQuiet(undefined)).not.toThrow();
    expect(() => logQuiet("a string")).not.toThrow();
    expect(() => logQuiet({ stack: 42, message: null })).not.toThrow();
    const cyclic = {};
    cyclic.self = cyclic;
    expect(() => logQuiet(cyclic)).not.toThrow();
    expect(quietTotal()).toBe(4);
  });

  it("quietOr resolves to its fallback and records the error", async () => {
    expect(await Promise.reject(new Error("no answer")).catch(quietOr(false))).toBe(false);
    expect(await Promise.reject(new Error("no images")).catch(quietOr([]))).toEqual([]);
    expect(await Promise.resolve("kept").catch(quietOr(""))).toBe("kept");
    expect(quietTotal()).toBe(2);
  });

  it("keeps at most QUIET_LIMIT groups, the most recent first, and forgets on clear", () => {
    for ( let i = 0; i < QUIET_LIMIT + 10; i++ ) logQuiet(new Error(`failure ${"x".repeat(i + 1)}`));
    expect(quietErrors()).toHaveLength(QUIET_LIMIT);
    clearQuiet();
    expect(quietErrors()).toEqual([]);
    expect(quietTotal()).toBe(0);
  });
});
