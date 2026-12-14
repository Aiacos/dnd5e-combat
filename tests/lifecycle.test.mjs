/** §636: the lifecycle of a use — what is judged without Foundry. */
import { describe, it, expect } from "vitest";
import { createUsageTracker, usageKind } from "../module/scripts/core/engine/lifecycle.mjs";

function setup(options={}) {
  const events = [];
  let clock = 0, n = 0;
  const tracker = createUsageTracker({ now: () => clock, emit: e => events.push(e), makeId: () => `u${++n}`, graceMs: 1000, maxMs: 60000,
    ...options });
  return { tracker, events, tick: ms => { clock += ms; } };
}

describe("use lifecycle", () => {
  it("begins once, however many times the engine relaunches the activity", () => {
    const { tracker, events } = setup();
    expect(tracker.enter("A", { kind: "spell" })).toBe("u1");
    expect(tracker.enter("A", { kind: "spell" })).toBe("u1");
    expect(events).toEqual([{ id: "u1", phase: "begin", reason: null, key: "A", kind: "spell" }]);
  });

  it("ends as used, and a later use of the same activity is a new one", () => {
    const { tracker, events } = setup();
    tracker.enter("A");
    expect(tracker.end("A", "used")).toBe("u1");
    expect(tracker.end("A", "used")).toBeNull();
    expect(tracker.enter("A")).toBe("u2");
    expect(events.map(e => `${e.id}:${e.phase}:${e.reason}`)).toEqual(["u1:begin:null", "u1:end:used", "u2:begin:null"]);
  });

  it("is given up when nothing holds it for the grace time", () => {
    const { tracker, events, tick } = setup();
    tracker.enter("A");
    tick(900);
    expect(tracker.sweep()).toEqual([]);
    tick(200);
    expect(tracker.sweep()).toEqual(["A"]);
    expect(events.at(-1)).toMatchObject({ phase: "end", reason: "cancelled" });
  });

  it("stays open while a window or an aiming is open for it, then gets a full grace", () => {
    const { tracker, tick } = setup();
    tracker.enter("A");
    tick(5000);
    expect(tracker.sweep(() => true)).toEqual([]);
    tick(900);
    expect(tracker.sweep(() => false)).toEqual([]);
    tick(200);
    expect(tracker.sweep(() => false)).toEqual(["A"]);
  });

  it("stays open while held (a relaunch running, a gate asking), and each hold releases once", () => {
    const { tracker, tick } = setup();
    tracker.enter("A");
    const release = tracker.hold("A");
    const other = tracker.hold("A");
    tick(10000);
    expect(tracker.sweep()).toEqual([]);
    release(); release();
    tick(10000);
    expect(tracker.sweep()).toEqual([]);
    other();
    tick(1100);
    expect(tracker.sweep()).toEqual(["A"]);
  });

  it("a hold on a use that is not open does nothing", () => {
    const { tracker } = setup();
    expect(() => tracker.hold("Z")()).not.toThrow();
    expect(tracker.size).toBe(0);
  });

  it("the safety net closes a use open for too long, even held", () => {
    const { tracker, events, tick } = setup();
    tracker.enter("A");
    tracker.hold("A");
    tick(60001);
    expect(tracker.sweep(() => true)).toEqual(["A"]);
    expect(events.at(-1).reason).toBe("stale");
  });

  it("a known exit ends it at once, even while some window holds every use open (#418)", () => {
    const { tracker, events, tick } = setup();
    tracker.enter("A");
    tick(5000);
    expect(tracker.sweep(() => true)).toEqual([]);
    expect(tracker.end("A")).toBe("u1");
    expect(events.at(-1)).toMatchObject({ phase: "end", reason: "cancelled", key: "A" });
    expect(tracker.size).toBe(0);
  });

  it("an unknown reason is read as cancelled; the list gives the open uses", () => {
    const { tracker, events } = setup();
    tracker.enter("A", { kind: "attack" });
    tracker.enter("B", { kind: "other" });
    expect(tracker.list().map(u => u.key)).toEqual(["A", "B"]);
    tracker.end("A", "whatever");
    expect(events.at(-1).reason).toBe("cancelled");
    expect(tracker.size).toBe(1);
  });

  it("names the nature of a use", () => {
    expect(usageKind({ itemType: "spell", activityType: "attack" })).toBe("spell");
    expect(usageKind({ itemType: "weapon", activityType: "attack" })).toBe("attack");
    expect(usageKind({ itemType: "feat", activityType: "save" })).toBe("other");
  });
});
