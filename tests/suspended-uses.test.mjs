/**
 * Issue #148: Scorching Ray at level 2, caster with Portent — two rays out of three are fired. The Portent gate suspends the
 * second ray to ask its question and relaunches it itself; the chain, which had received nothing from `activity.use()`,
 * stopped. It now reads the relaunch recorded here.
 */
import { describe, it, expect, vi } from "vitest";
import { suspendUse, suspendedUse, useLeft } from "../module/scripts/runtime/engine/suspended-uses.mjs";

describe("uses suspended by a gate", () => {
  it("nothing recorded: no relaunch to wait for", () => {
    expect(suspendedUse("Actor.a.Item.b.Activity.c")).toBe(null);
  });
  it("the recorded relaunch is read during the question, and returns the result with its card", async () => {
    let answer;
    const relaunch = new Promise(resolve => { answer = resolve; });
    suspendUse("act.1", relaunch);
    const read = suspendedUse("act.1");
    expect(read).not.toBe(null);
    answer({ message: { id: "m1" } });
    expect(await read).toEqual({ message: { id: "m1" } });
  });
  it("a use that does not go through (countered spell, interrupted relaunch): null, not an error", async () => {
    expect(await suspendUse("act.2", Promise.resolve(undefined))).toBe(null);
    expect(await suspendUse("act.3", Promise.resolve({}))).toBe(null);
    expect(await suspendUse("act.4", Promise.reject(new Error("interrompue")))).toBe(null);
  });
  it("still readable just after being settled, then forgotten", async () => {
    vi.useFakeTimers();
    const settled = suspendUse("act.5", Promise.resolve({ message: { id: "m5" } }));
    await settled;
    await Promise.resolve();
    expect(suspendedUse("act.5")).toBe(settled);
    vi.advanceTimersByTime(2500);
    expect(suspendedUse("act.5")).toBe(null);
    vi.useRealTimers();
  });
  it("a more recent relaunch of the same activity is not erased by forgetting the previous one", async () => {
    vi.useFakeTimers();
    const first = suspendUse("act.6", Promise.resolve({ message: { id: "a" } }));
    await first; await Promise.resolve();
    vi.advanceTimersByTime(1500);
    const second = suspendUse("act.6", new Promise(() => {}));
    vi.advanceTimersByTime(1000);
    expect(suspendedUse("act.6")).toBe(second);
    vi.useRealTimers();
  });
});

describe("does a use leave, in the end (useLeft)", () => {
  const card = { message: { id: "m" } };
  it("it gave its card: yes; nothing at all, or cancelled in a window (null): no", async () => {
    expect(await useLeft("left.1", async () => card)).toBe(true);
    expect(await useLeft("left.1", async () => undefined)).toBe(false);
    expect(await useLeft("left.1", async () => null)).toBe(false);
  });
  it("suspended by a gate, then relaunched: awaited, yes", async () => {
    let answer;
    const left = useLeft("left.2", async () => { suspendUse("left.2", new Promise(r => { answer = r; })); });
    let settled = false;
    left.then(() => { settled = true; });
    await new Promise(r => setTimeout(r, 20));
    expect(settled).toBe(false);
    answer(card);
    expect(await left).toBe(true);
  });
  it("opposite: suspended, then countered or lost: no", async () => {
    expect(await useLeft("left.3", async () => { suspendUse("left.3", Promise.resolve(undefined)); })).toBe(false);
  });
  it("an earlier relaunch, still readable, is not taken for this use's answer", async () => {
    await suspendUse("left.4", Promise.resolve(card));
    expect(suspendedUse("left.4")).not.toBe(null);
    expect(await useLeft("left.4", async () => null)).toBe(false);
    expect(await useLeft("left.4", async () => { suspendUse("left.4", Promise.resolve(undefined)); })).toBe(false);
    expect(await useLeft("left.4", async () => { suspendUse("left.4", Promise.resolve(card)); })).toBe(true);
  });
});
