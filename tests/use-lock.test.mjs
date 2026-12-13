import { describe, it, expect } from "vitest";
import { createUseLock, silentDouble, STALE_USE_LOCK_MS } from "../module/scripts/core/turn/use-lock.mjs";

// #418: one use at a time per creature — a second click waits until the budget paid for the first.
function make() {
  let t = 0;
  let n = 0;
  const lock = createUseLock({ now: () => t, makeId: () => `lock${++n}` });
  return { lock, tick: ms => { t += ms; } };
}

describe("createUseLock", () => {
  it("the first use takes the lock, a second use of the same creature waits", () => {
    const { lock } = make();
    const first = lock.enter("wizard", "dagger");
    expect(first).toEqual({ wait: false, id: "lock1" });
    expect(lock.enter("wizard", "dagger")).toEqual({ wait: true });
    expect(lock.enter("wizard", "fire-bolt")).toEqual({ wait: true });
  });

  it("a relaunch of the locked use carries its id and passes", () => {
    const { lock } = make();
    const { id } = lock.enter("wizard", "dagger");
    expect(lock.enter("wizard", "dagger", id)).toEqual({ wait: false, id });
  });

  it("another creature is not held", () => {
    const { lock } = make();
    lock.enter("wizard", "dagger");
    expect(lock.enter("zombie", "slam").wait).toBe(false);
  });

  it("release gives the waiting uses back in their order, once", () => {
    const { lock } = make();
    const { id } = lock.enter("wizard", "dagger");
    const a = () => "a";
    const b = () => "b";
    lock.wait("wizard", "dagger", a);
    lock.wait("wizard", "fire-bolt", b);
    expect(lock.release("wizard", "other")).toEqual([]);
    expect(lock.release("wizard", id).map(w => w.resume)).toEqual([a, b]);
    expect(lock.release("wizard", id)).toEqual([]);
    expect(lock.enter("wizard", "dagger").wait).toBe(false);
  });

  it("a use given up frees its creature by its activity: its doubles are given up, the other uses resume", () => {
    const { lock } = make();
    lock.enter("wizard", "dagger");
    const again = () => {};
    const other = () => {};
    lock.wait("wizard", "dagger", again);
    lock.wait("wizard", "fire-bolt", other);
    expect(lock.releaseActivity("ray-of-sickness")).toEqual({ dropped: [], resumed: [] });
    const { dropped, resumed } = lock.releaseActivity("dagger");
    expect(dropped.map(w => w.resume)).toEqual([again]);
    expect(resumed.map(w => w.resume)).toEqual([other]);
    expect(lock.holder("wizard")).toBe(null);
  });

  it("a lock never given back is forgotten after the stale delay", () => {
    const { lock, tick } = make();
    lock.enter("wizard", "dagger");
    tick(STALE_USE_LOCK_MS + 1);
    expect(lock.enter("wizard", "dagger").wait).toBe(false);
  });

  it("a relaunch whose lock was already given back takes it again with the same id", () => {
    const { lock } = make();
    const { id } = lock.enter("wizard", "dagger");
    lock.release("wizard", id);
    expect(lock.enter("wizard", "dagger", id)).toEqual({ wait: false, id });
  });
});

// #418, owner's answer: a double click with nothing left to pay with is ignored in silence; anything else keeps its window.
describe("silentDouble", () => {
  it("a double of the same activity that lacks the action, the Bonus Action or the attack is ignored", () => {
    expect(silentDouble({ sameActivity: true, budgetKeys: ["noAction"] })).toBe(true);
    expect(silentDouble({ sameActivity: true, budgetKeys: ["noBonus"] })).toBe(true);
    expect(silentDouble({ sameActivity: true, budgetKeys: ["lightExtraUsed", "noBonus"] })).toBe(true);
  });
  it("a legal double (Extra Attack's second attack) goes on", () => {
    expect(silentDouble({ sameActivity: true, budgetKeys: [] })).toBe(false);
  });
  it("another activity, or another reason, keeps the legality window", () => {
    expect(silentDouble({ sameActivity: false, budgetKeys: ["noAction"] })).toBe(false);
    expect(silentDouble({ sameActivity: true, budgetKeys: ["notYourTurn"] })).toBe(false);
    expect(silentDouble({ sameActivity: true, budgetKeys: ["slotAlreadyCast"] })).toBe(false);
  });
});
