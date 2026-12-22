import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { openTokenHud } from "../module/scripts/ui/token-hud.mjs";

const kept = globalThis.canvas;
afterAll(() => { if ( kept === undefined ) delete globalThis.canvas; else globalThis.canvas = kept; });
let calls;
const tokenDoc = controlled => ({ object: { controlled, control: vi.fn(options => { calls.push(["control", options]); }) } });
beforeEach(() => { calls = []; globalThis.canvas = { hud: { token: { bind: token => { calls.push(["bind", token]); } } } }; });

describe("MNU-71: « Token HUD » opens Foundry's HUD on a selected token", () => {
  it("a token not selected becomes the only one selected, before the HUD opens on it", () => {
    const doc = tokenDoc(false);
    openTokenHud(doc);
    expect(calls).toEqual([["control", { releaseOthers: true, switchView: false }], ["bind", doc.object]]);
  });
  it("a token already selected: the selection stays", () => {
    const doc = tokenDoc(true);
    openTokenHud(doc);
    expect(calls).toEqual([["bind", doc.object]]);
  });
  it("no token drawn: nothing", () => {
    openTokenHud({ object: null });
    openTokenHud(null);
    expect(calls).toEqual([]);
  });
});
