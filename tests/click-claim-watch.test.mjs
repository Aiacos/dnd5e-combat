/**
 * §39.3 — the hover is asked again when the creature under the mouse changes (ui/click-claim-watch.mjs): it dies under a still mouse,
 * a neighbour module now takes the click, and the engine's preview must follow. The router and the mouse are replaced: only the wiring
 * is read here; whose change counts is in tests/click-claim.test.mjs.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";

const routes = new Map();
const moves = [];
const mouse = { lastPointer: null, lastStruck: null };
vi.mock("../module/scripts/ui/click-attack.mjs", () => ({ lastStruck: () => mouse.lastStruck }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.set(hook, { handler, options }) }));
vi.mock("../module/scripts/ui/pointer-mouse.mjs", () => ({ get lastPointer() { return mouse.lastPointer; },
  onPointerMove: event => moves.push(event) }));

const saved = { foundry: globalThis.foundry, canvas: globalThis.canvas };
globalThis.foundry = { utils: { debounce: (fn, ms) => { fn.delay = ms; return fn; } } };
const { registerClaimWatch } = await import("../module/scripts/ui/click-claim-watch.mjs");
afterAll(() => Object.assign(globalThis, saved));

const VIEW = { name: "the canvas view" };
const actor = { name: "hovered" };

beforeEach(() => {
  routes.clear();
  moves.length = 0;
  mouse.lastStruck = null;
  mouse.lastPointer = { target: VIEW, clientX: 320, clientY: 240, altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, buttons: 1 };
  globalThis.canvas = { tokens: { hover: { actor } } };
  registerClaimWatch();
});

describe("the hover asked again when the creature under the mouse changes", () => {
  it("listens to the actor, its items and its effects — through the router, each with a label", () => {
    expect([...routes.keys()].sort()).toEqual(["createActiveEffect", "createItem", "deleteActiveEffect", "deleteItem", "updateActiveEffect", "updateActor", "updateItem"]);
    for ( const { options } of routes.values() ) expect(options.label).toBeTruthy();
  });
  it("the hovered creature dies (HP, then the Dead effect): the hover is replayed at the last mouse point, no button held", () => {
    routes.get("updateActor").handler(actor, { system: { attributes: { hp: { value: 0 } } } });
    routes.get("createActiveEffect").handler({ parent: actor });
    expect(moves).toHaveLength(2);
    expect(moves[0]).toEqual({ target: VIEW, clientX: 320, clientY: 240, buttons: 0, altKey: true, ctrlKey: false, shiftKey: false, metaKey: false });
  });
  it("its corpse is emptied: replayed too", () => {
    routes.get("deleteItem").handler({ parent: actor });
    expect(moves).toHaveLength(1);
  });
  it("opposite: another creature changes, or nothing is under the mouse — nothing is replayed", () => {
    routes.get("updateActor").handler({ name: "another" }, {});
    routes.get("createItem").handler({ parent: { name: "another" } });
    globalThis.canvas = { tokens: { hover: null } };
    routes.get("updateActor").handler(actor, {});
    expect(moves).toHaveLength(0);
  });
  it("third review: the enemy the click attack strikes UNDER the hovered corpse dies — replayed too, its preview must go", () => {
    const below = { name: "struck under the corpse" };
    mouse.lastStruck = { actor: below };
    routes.get("updateActor").handler(below, { system: { attributes: { hp: { value: 0 } } } });
    routes.get("createActiveEffect").handler({ parent: below });
    expect(moves).toHaveLength(2);
  });
  it("opposite: the mouse never moved on this client — nothing to replay", () => {
    mouse.lastPointer = null;
    routes.get("updateActor").handler(actor, {});
    expect(moves).toHaveLength(0);
  });
});
