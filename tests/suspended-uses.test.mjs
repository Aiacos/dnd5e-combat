/**
 * Issue #148 : Rayon ardent au niveau 2, lanceur avec le Présage — deux rayons partent sur trois. La porte du Présage suspend le
 * deuxième rayon pour poser sa question et le relance elle-même ; l'enchaînement, qui n'avait rien reçu de `activity.use()`,
 * s'arrêtait. Il lit maintenant la relance inscrite ici.
 */
import { describe, it, expect, vi } from "vitest";
import { suspendUse, suspendedUse, useLeft } from "../module/scripts/runtime/engine/suspended-uses.mjs";

describe("les utilisations suspendues par une porte", () => {
  it("rien d'inscrit : aucune relance à attendre", () => {
    expect(suspendedUse("Actor.a.Item.b.Activity.c")).toBe(null);
  });
  it("la relance inscrite se lit pendant la question, et rend le résultat avec sa carte", async () => {
    let answer;
    const relaunch = new Promise(resolve => { answer = resolve; });
    suspendUse("act.1", relaunch);
    const read = suspendedUse("act.1");
    expect(read).not.toBe(null);
    answer({ message: { id: "m1" } });
    expect(await read).toEqual({ message: { id: "m1" } });
  });
  it("une utilisation qui ne part pas (sort contré, relance interrompue) : null, pas une erreur", async () => {
    expect(await suspendUse("act.2", Promise.resolve(undefined))).toBe(null);
    expect(await suspendUse("act.3", Promise.resolve({}))).toBe(null);
    expect(await suspendUse("act.4", Promise.reject(new Error("interrompue")))).toBe(null);
  });
  it("encore lisible juste après avoir été tranchée, puis oubliée", async () => {
    vi.useFakeTimers();
    const settled = suspendUse("act.5", Promise.resolve({ message: { id: "m5" } }));
    await settled;
    await Promise.resolve();
    expect(suspendedUse("act.5")).toBe(settled);
    vi.advanceTimersByTime(2500);
    expect(suspendedUse("act.5")).toBe(null);
    vi.useRealTimers();
  });
  it("une relance plus récente de la même activité n'est pas effacée par l'oubli de la précédente", async () => {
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
