/** Opt-in condition waits of the scenario launcher (`DAS_SCENARIO_WAITS=fast`): tools/lib/waits.mjs. */
import { describe, it, expect } from "vitest";
import { frameWait, waitMode, waitStable, waitUntil } from "../tools/lib/waits.mjs";

/** A fake clock: `sleep` advances it, nothing really waits. */
function clock() {
  let t = 0;
  const slept = [];
  return { now: () => t, sleep: async ms => { slept.push(ms); t += ms; }, slept, advance: ms => { t += ms; } };
}

describe("waitMode", () => {
  it("fixed by default, fast only when asked", () => {
    expect(waitMode({})).toBe("fixed");
    expect(waitMode({ DAS_SCENARIO_WAITS: "" })).toBe("fixed");
    expect(waitMode({ DAS_SCENARIO_WAITS: "fixed" })).toBe("fixed");
    expect(waitMode({ DAS_SCENARIO_WAITS: "nonsense" })).toBe("fixed");
    expect(waitMode({ DAS_SCENARIO_WAITS: "fast" })).toBe("fast");
    expect(waitMode({ DAS_SCENARIO_WAITS: " FAST " })).toBe("fast");
  });
});

describe("waitUntil", () => {
  it("returns at once when the condition already holds", async () => {
    const c = clock();
    const r = await waitUntil(() => true, { ceilingMs: 2500, ...c });
    expect(r).toMatchObject({ met: true, waitedMs: 0 });
    expect(c.slept).toEqual([]);
  });
  it("polls until the condition holds", async () => {
    const c = clock();
    let n = 0;
    const r = await waitUntil(() => ++n >= 3, { ceilingMs: 2500, stepMs: 200, ...c });
    expect(r).toMatchObject({ met: true, waitedMs: 400 });
  });
  it("never waits past the ceiling, and says the condition did not hold", async () => {
    const c = clock();
    const r = await waitUntil(() => false, { ceilingMs: 500, stepMs: 200, ...c });
    expect(r.met).toBe(false);
    expect(r.waitedMs).toBe(500);
    expect(c.slept).toEqual([200, 200, 100]);
  });
  it("a check that throws counts as not yet", async () => {
    const c = clock();
    let n = 0;
    const r = await waitUntil(() => { if ( ++n < 2 ) throw new Error("connector busy"); return "ok"; }, { ceilingMs: 1000, stepMs: 150, ...c });
    expect(r).toMatchObject({ met: true, value: "ok", waitedMs: 150 });
  });
});

describe("waitStable", () => {
  it("stops on two equal readings in a row", async () => {
    const c = clock();
    const readings = [{ hp: 10 }, { hp: 12 }, { hp: 12 }, { hp: 99 }];
    const r = await waitStable(() => readings.shift(), { ceilingMs: 1500, stepMs: 250, ...c });
    expect(r).toMatchObject({ stable: true, reads: 3, waitedMs: 500 });
  });
  it("gives up at the ceiling when the scene keeps changing", async () => {
    const c = clock();
    let n = 0;
    const r = await waitStable(() => ({ n: n++ }), { ceilingMs: 1500, stepMs: 250, ...c });
    expect(r.stable).toBe(false);
    expect(r.waitedMs).toBe(1500);
  });
  it("a failed reading restarts the comparison", async () => {
    const c = clock();
    const readings = ["a", new Error("x"), "a", "a"];
    const r = await waitStable(() => { const v = readings.shift(); if ( v instanceof Error ) throw v; return v; }, { ceilingMs: 5000, stepMs: 100, ...c });
    expect(r).toMatchObject({ stable: true, reads: 4 });
  });
});

describe("frameWait", () => {
  it("fixed mode sleeps the old value and ignores the condition", async () => {
    const c = clock();
    let called = false;
    const waited = await frameWait("fixed", 1500, async () => { called = true; }, c);
    expect(waited).toBe(1500);
    expect(called).toBe(false);
    expect(c.slept).toEqual([1500]);
  });
  it("fast mode runs the condition with the old value as ceiling", async () => {
    const c = clock();
    let ceiling = null;
    const waited = await frameWait("fast", 2500, async ms => { ceiling = ms; c.advance(300); }, c);
    expect(ceiling).toBe(2500);
    expect(waited).toBe(300);
  });
  it("fast mode without a condition keeps the fixed sleep", async () => {
    const c = clock();
    expect(await frameWait("fast", 500, null, c)).toBe(500);
  });
  it("fast mode with nothing to wait for returns at once", async () => {
    const c = clock();
    expect(await frameWait("fast", 500, () => null, c)).toBe(0);
  });
});
