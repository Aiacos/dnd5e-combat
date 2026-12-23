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
const { claimedByNeighbour, pressOf, concerns } = await import("../module/scripts/ui/click-claim.mjs");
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
    expect(hover).toContain("const claimed = !targeting && !picking && claimedByNeighbour(event, { hover: true });");
  });
  it("a claimed hover clears what the engine showed: reticle, path, hit chance, cursor", () => {
    const block = hover.slice(hover.indexOf("if ( claimed ) {"), hover.indexOf("return;", hover.indexOf("if ( claimed ) {")));
    for ( const step of ["setReticleRefused(false)", "clearPreview()"] ) expect(block, step).toContain(step);
    const clear = source.slice(source.indexOf("export function clearPreview"), source.indexOf("export function forgetHover"));
    for ( const step of ["previewPath(previewed, null)", "hideHitChance()", "setCursor(null)"] ) expect(clear, step).toContain(step);
  });
  it("the answer is asked at every move, before the hover's key is compared, and is part of that key (review of 2026-12-23)", () => {
    const ask = hover.indexOf("const claimed =");
    expect(ask).toBeGreaterThan(0);
    expect(ask).toBeLessThan(hover.indexOf("if ( id === lastHoverKey ) return;"));
    expect(hover).toMatch(/const id = `[^\n]*\|\$\{claimed\}\|[^\n]*`;/);
    // The cleared preview forgets the key: it is put back, or every move under a neighbour's cursor would clear again.
    expect(hover).toMatch(/if \( claimed \) \{[^\n]*clearPreview\(\); lastHoverKey = id; return; \}/);
  });
  it("a claimed click is not the engine's, but still stops the character's walk at its release (§99)", () => {
    expect(down).toContain("claimedByNeighbour(event) ) { down.claimed = true; return; }");
    const up = source.slice(source.indexOf("export function onPointerUp"), source.indexOf("function middleDown"));
    const claimed = up.indexOf("if ( start.claimed ) {");
    expect(claimed).toBeGreaterThan(up.indexOf("LONG_PRESS_MS"));   // a drag or a long press on it stops nothing
    expect(up.slice(claimed, up.indexOf("\n", claimed))).toMatch(/busy && selecting\(\) && actingToken\(\) \) interruptWalk\(actingToken\(\)\); return; \}/);
    for ( const step of ["hoveredToken()", "engageWith(", "moveTo("] ) expect(up.slice(0, claimed), step).not.toContain(step);
  });
});

describe("whose change asks the hover again", () => {
  const actor = { name: "the creature under the mouse" };
  it("the actor, one of its items, one of its effects, an effect of one of its items", () => {
    const item = { parent: actor };
    expect(concerns(actor, actor)).toBe(true);
    expect(concerns(item, actor)).toBe(true);
    expect(concerns({ parent: actor }, actor)).toBe(true);
    expect(concerns({ parent: item }, actor)).toBe(true);
  });
  it("opposite: another actor's documents, or no creature under the mouse", () => {
    const other = { name: "another" };
    expect(concerns(other, actor)).toBe(false);
    expect(concerns({ parent: other }, actor)).toBe(false);
    expect(concerns(actor, null)).toBe(false);
    expect(concerns(actor, undefined)).toBe(false);
  });
});
