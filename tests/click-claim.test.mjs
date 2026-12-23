/**
 * §39.3 — a neighbour module claims a left click on the board (`dnd5e-combat.claimClick`): asked at the press, and while hovering so that
 * the engine previews only what its own click will do (owner, 2026-12-23: what the cursor shows is what the click does).
 * `ui/click-claim.mjs` is loaded with a synthetic `Hooks`; where the mouse asks is read in the source (ui/pointer-mouse.mjs).
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const saved = globalThis.Hooks;
let calls, answer;
globalThis.Hooks = { call: (name, ...args) => { calls.push({ name, args }); return answer; } };
const { claimedByNeighbour, pressOf } = await import("../module/scripts/ui/click-claim.mjs");
afterAll(() => { globalThis.Hooks = saved; });
beforeEach(() => { calls = []; answer = true; });

const VIEW = { name: "the canvas view" };
/** A mouse move as the browser sends it: no button pressed. */
const move = (extra={}) => ({ target: VIEW, clientX: 320, clientY: 240, button: -1, buttons: 0, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });

describe("the press a hover would lead to", () => {
  it("is a plain left press at the same place, with the keys held", () => {
    expect(pressOf(move({ altKey: true }))).toEqual({ target: VIEW, clientX: 320, clientY: 240, button: 0, buttons: 1,
      shiftKey: false, ctrlKey: false, altKey: true, metaKey: false });
  });
  it("is made from a replayed hover too (an object with no key fields)", () => {
    expect(pressOf({ target: VIEW, clientX: 1, clientY: 2 })).toMatchObject({ button: 0, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false });
  });
});

describe("claimedByNeighbour", () => {
  it("at the press: the hook gets the event itself, and `{ hover: false }`", () => {
    const press = { target: VIEW, button: 0, clientX: 320, clientY: 240 };
    expect(claimedByNeighbour(press)).toBe(false);
    expect(calls).toEqual([{ name: "dnd5e-combat.claimClick", args: [press, { hover: false }] }]);
    expect(calls[0].args[0]).toBe(press);
  });
  it("while hovering: the hook gets the left press of that place (never the move, whose button is -1), and `{ hover: true }`", () => {
    const mouse = move();
    expect(claimedByNeighbour(mouse, { hover: true })).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].args[0]).not.toBe(mouse);
    expect(calls[0].args[0]).toMatchObject({ target: VIEW, clientX: 320, clientY: 240, button: 0 });
    expect(calls[0].args[1]).toEqual({ hover: true });
  });
  it("claimed only when a listener answers false", () => {
    answer = false;
    expect(claimedByNeighbour(move(), { hover: true })).toBe(true);
    expect(claimedByNeighbour({ target: VIEW, button: 0 })).toBe(true);
    answer = undefined;
    expect(claimedByNeighbour(move(), { hover: true })).toBe(false);
  });
});

describe("where the mouse asks (ui/pointer-mouse.mjs)", () => {
  const source = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "ui", "pointer-mouse.mjs"), "utf8");
  const down = source.slice(source.indexOf("export function onPointerDown"), source.indexOf("export function onPointerUp"));
  const hover = source.slice(source.indexOf("export const onPointerMove"), source.indexOf("export let lastPointer"));

  it("the hook is emitted in one place only", () => {
    expect(source).not.toMatch(/claimClick/);
  });
  it("at the press: after the engine's own aiming, before anything is done with the token under the mouse", () => {
    const ask = down.indexOf("claimedByNeighbour(event)");
    expect(ask).toBeGreaterThan(down.indexOf("aimingByClick()"));
    expect(ask).toBeLessThan(down.indexOf("const hover = hoveredToken()"));
  });
  it("while hovering: before the attack, the hit chance, the path and the cursor are previewed", () => {
    const ask = hover.indexOf("claimedByNeighbour(event, { hover: true })");
    expect(ask).toBeGreaterThan(0);
    for ( const step of ["attackPlanOf(", "showHitChance(", "showAttackLine(", "planPath(", "setCursor(cursor)"] ) expect(hover.indexOf(step, ask), step).toBeGreaterThan(ask);
    for ( const step of ["attackPlanOf(", "showHitChance(", "planPath("] ) expect(hover.slice(0, ask), step).not.toContain(step);
  });
  it("opposite: an aiming keeps its preview — its click is the engine's, as at the press", () => {
    expect(hover).toMatch(/if \( !targeting && !picking && claimedByNeighbour\(event, \{ hover: true \}\) \)/);
  });
  it("a claimed hover clears what the engine showed: cursor, reticle, path", () => {
    const ask = hover.indexOf("claimedByNeighbour(event, { hover: true })");
    const block = hover.slice(ask, hover.indexOf("return;", ask));
    for ( const step of ["setCursor(null)", "setReticleRefused(false)", "previewPath(previewed, null)"] ) expect(block, step).toContain(step);
    expect(hover.lastIndexOf("hideHitChance();", ask)).toBeGreaterThan(0);
  });
});
