import { describe, it, expect } from "vitest";
import { createUseLock, STALE_USE_LOCK_MS } from "../module/scripts/core/turn/use-lock.mjs";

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
    lock.wait("wizard", a);
    lock.wait("wizard", b);
    expect(lock.release("wizard", "other")).toEqual([]);
    expect(lock.release("wizard", id)).toEqual([a, b]);
    expect(lock.release("wizard", id)).toEqual([]);
    expect(lock.enter("wizard", "dagger").wait).toBe(false);
  });

  it("a use given up frees its creature by its activity", () => {
    const { lock } = make();
    lock.enter("wizard", "dagger");
    const resume = () => {};
    lock.wait("wizard", resume);
    expect(lock.releaseActivity("fire-bolt")).toEqual([]);
    expect(lock.releaseActivity("dagger")).toEqual([resume]);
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
