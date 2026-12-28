import { afterAll, beforeEach, describe, expect, it } from "vitest";

/**
 * §125: the targets an action holds, told apart from a target the user sets by hand (adapter/engine/show-targets.mjs). `setTargets` below
 * calls `targetToken` as Foundry does: synchronously, for each target really added or removed.
 */
const kept = Object.fromEntries(["game", "canvas"].map(k => [k, globalThis[k]]));
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

const { asEngine, forgetInFlight, handleTargetsQuery, keepTargets, leftoverTargets, noteInFlight, onTargetSet } = await import("../module/scripts/adapter/engine/show-targets.mjs");

const token = id => ({ id, document: { uuid: id }, setTarget(on, { releaseOthers=true }={}) {
  const ids = Array.from(user.targets).map(t => t.id).filter(x => (x !== id) && !releaseOthers);
  canvas.tokens.setTargets(on ? [...ids, id] : ids);
} });
const user = { isSelf: true, isGM: true, targets: new Set() };
const all = { a: token("a"), b: token("b") };
const ids = () => Array.from(user.targets).map(t => t.id);
const HELP = { uuid: "help" }, RAY = { uuid: "ray" };

beforeEach(() => {
  user.targets = new Set();
  globalThis.game = { user };
  globalThis.fromUuidSync = uuid => ({ object: all[uuid] });
  globalThis.canvas = { tokens: { setTargets(wanted) {
    for ( const t of Array.from(user.targets) ) if ( !wanted.includes(t.id) ) { user.targets.delete(t); onTargetSet(user, t, false); }
    for ( const id of wanted ) if ( !user.targets.has(all[id]) ) { user.targets.add(all[id]); onTargetSet(user, all[id], true); }
  } } };
  forgetInFlight();
  canvas.tokens.setTargets(["a"]);
  noteInFlight(HELP);
});
afterAll(() => { delete globalThis.fromUuidSync; });

describe("targets held by the last action", () => {
  it("inherited by another activity, not by the same one", () => {
    expect(leftoverTargets(RAY)).toBe(true);
    expect(leftoverTargets(HELP)).toBe(false);
  });

  it("a target set by hand is the user's, the same creature included", () => {
    canvas.tokens.setTargets([]);
    canvas.tokens.setTargets(["a"]);
    expect(leftoverTargets(RAY)).toBe(false);
  });

  it("a release alone, or another user's target, forgets nothing", () => {
    canvas.tokens.setTargets([]);
    onTargetSet({ isSelf: false }, all.a, true);
    asEngine(() => canvas.tokens.setTargets(["a"]));
    expect(leftoverTargets(RAY)).toBe(true);
  });

  it("the engine's own swap and restore keep the hold; so do the targets shown for an area", () => {
    asEngine(() => canvas.tokens.setTargets(["b"]));
    asEngine(() => canvas.tokens.setTargets(["a"]));
    expect(leftoverTargets(RAY)).toBe(true);
    handleTargetsQuery({ tokens: ["a"] });
    expect(leftoverTargets(RAY)).toBe(true);
  });

  it("an exception inside does not leave the mark up", () => {
    expect(() => asEngine(() => { throw new Error("x"); })).toThrow("x");
    canvas.tokens.setTargets([]);
    canvas.tokens.setTargets(["a"]);
    expect(leftoverTargets(RAY)).toBe(false);
  });

  it("`keepTargets` puts back the targets and the hold after a reaction took others", () => {
    const putBack = keepTargets();
    canvas.tokens.setTargets(["b"]);
    noteInFlight(RAY);
    putBack();
    expect(ids()).toEqual(["a"]);
    expect(leftoverTargets(RAY)).toBe(true);
    expect(leftoverTargets(HELP)).toBe(false);
  });
});
