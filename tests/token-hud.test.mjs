import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { mayOpenHud, openTokenHud, toggleTokenHud } from "../module/scripts/ui/token-hud.mjs";

const kept = globalThis.canvas;
afterAll(() => { if ( kept === undefined ) delete globalThis.canvas; else globalThis.canvas = kept; });
let calls;
const tokenDoc = controlled => ({ object: { controlled, control: vi.fn(options => { calls.push(["control", options]); }) } });
beforeEach(() => { calls = []; globalThis.canvas = { hud: { token: { bind: token => { calls.push(["bind", token]); }, close: () => { calls.push(["close"]); } } } }; });

describe("MNU-17: the middle click on a token", () => {
  it("opens the HUD, and closes it when it is already open on that token", () => {
    const doc = tokenDoc(true);
    toggleTokenHud(doc);
    doc.object.hasActiveHUD = true;
    toggleTokenHud(doc);
    expect(calls).toEqual([["bind", doc.object], ["close"]]);
  });
  it("asks the core's own rule who may open it", () => {
    const user = globalThis.game;
    globalThis.game = { user: { id: "u" } };
    const press = { type: "pointerdown" };
    const object = { _canHUD: vi.fn(() => false) };
    expect(mayOpenHud({ object }, press)).toBe(false);
    expect(object._canHUD).toHaveBeenCalledWith(game.user, press);
    expect(mayOpenHud({ object: { _canHUD: () => true } }, press)).toBe(true);
    expect(mayOpenHud({ object: null }, press)).toBe(false);
    canvas.tokens = { _placementContext: {} };   // tokens being placed: the click is the placement's
    expect(mayOpenHud({ object: { _canHUD: () => true } }, press)).toBe(false);
    globalThis.game = user;
  });
});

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
