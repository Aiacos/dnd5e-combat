/**
 * MNU-04 for the GM with no token in hand (#470): a real press and release of ui/pointer-mouse.mjs on a token. An object the engine does
 * not pilot, with nothing to offer, gives the click to what lies under it, else to the square; any other token keeps its own menu.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

const world = {}, opened = [];
const ui = "../module/scripts/ui";
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ actingToken: () => null, busy: false, dashing: null, picking: null, placing: null, recalling: null, targeting: null,
  setting: () => null, inCombat: () => false, pendingTargeting: () => null }));
vi.mock("../module/scripts/ui/pointer-menu.mjs", () => ({ menu: null, closeMenu() {}, openMenu() {}, openTargetMenu: (_event, target) => opened.push(target) }));
vi.mock("../module/scripts/ui/menu-target.mjs", () => ({ tokenTarget: (document, token) => ({ kind: "token", document, token }), doorTarget: vi.fn(),
  squareTarget: (point, token) => ({ kind: "square", point, token }), entriesOf: ({ document }) => world.entries[document.id] ?? [] }));
vi.mock("../module/scripts/ui/menu-stack.mjs", () => ({ stackOf: () => [], targetBelow: (_point, _target, opens) => world.below.find(opens) ?? null }));
vi.mock("../module/scripts/ui/menu-entries-place.mjs", () => ({ hoveredDoor: () => null, doorEntries: () => [], stairsEntries: () => [] }));
vi.mock("../module/scripts/ui/menu-entries-self.mjs", () => ({ hasSelfMenu: () => { throw new Error("no token in hand"); } }));
vi.mock("../module/scripts/ui/menu-hud-column.mjs", () => ({ hasHudColumn: () => false }));
vi.mock("../module/scripts/ui/stack-unfold.mjs", () => ({ unfoldedToken: () => world.chip, unfoldedThing: () => null, unfoldPress: () => !!world.chip, clickThing: vi.fn() }));
vi.mock("../module/scripts/ui/aim-stack.mjs", () => ({ aimedToken: t => t }));
vi.mock("../module/scripts/ui/stack-objects.mjs", () => ({ aimOver: t => t }));
vi.mock("../module/scripts/ui/actor-menu.mjs", () => ({ hasActorMenu: () => false, menuGesture: () => "right", pressOpensHud: () => false, pressOpensMenu: () => false, rightClickToFoundry: () => false }));
vi.mock("../module/scripts/ui/hitchance.mjs", () => ({ hideHitChance() {} }));
vi.mock("../module/scripts/ui/click-claim.mjs", () => ({ claimedByNeighbour: () => false }));
vi.mock("../module/scripts/runtime/turn/turn.mjs", () => ({ openLegalityDialogs: () => [], closeLegalityDialogs: vi.fn(), askAnyway: vi.fn() }));
vi.mock("../module/scripts/runtime/engine/cancel.mjs", () => ({ pendingRoll: () => null, cancelPendingRoll: vi.fn() }));
vi.mock("../module/scripts/adapter/table/unpiloted-object.mjs", () => ({ isUnpilotedObject: doc => doc?.isTrap === true }));

const kept = Object.fromEntries(["window", "canvas", "game", "ui", "foundry", "Hooks", "CONFIG"].map(k => [k, globalThis[k]]));
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll() {} };
globalThis.CONFIG = { specialStatusEffects: {} };
const { onPointerDown, onPointerUp } = await import(`${ui}/pointer-mouse.mjs`);
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

const view = {};
const trap = { id: "trap", isTrap: true }, goblin = { id: "goblin" };
const square = { kind: "square", point: { x: 5, y: 5 }, token: null };
let now = 0;
vi.spyOn(Date, "now").mockImplementation(() => now);
function rightClick(document) {
  now += 1000;   // never the second half of a double right-click
  canvas.tokens.hover = { document };
  const event = { target: view, button: 2, buttons: 2, clientX: 5, clientY: 5, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
    preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
  onPointerDown(event);
  onPointerUp(event);
  expect(event.preventDefault).toHaveBeenCalled();
  return opened.splice(0);
}
beforeEach(() => {
  opened.length = 0;
  Object.assign(world, { entries: {}, below: [], chip: null });
  globalThis.game = { user: { isGM: true } };
  globalThis.ui = { controls: { tool: { name: "select" } } };
  globalThis.canvas = { ready: true, app: { view }, tokens: { active: true, controlled: [], hover: null }, canvasCoordinatesFromClient: p => ({ x: p.x, y: p.y }) };
});

describe("MNU-04, no token in hand: a click on an object with nothing to offer is never lost", () => {
  it("nothing under it: the square", () => {
    expect(rightClick(trap)).toEqual([square]);
  });
  it("a creature under it: that creature", () => {
    const below = { kind: "token", document: { id: "ogre" }, token: null };
    world.below = [below];
    expect(rightClick(trap)).toEqual([below]);
  });
  it("its own chip of an unfolded pile: the square, whatever lies under", () => {
    world.below = [{ kind: "token", document: { id: "ogre" }, token: null }];
    world.chip = trap;
    expect(rightClick(trap)).toEqual([square]);
  });
  it("opposite: an object with an entry, and a creature, keep their own menu", () => {
    world.entries = { trap: [{ label: "Disarm" }] };
    expect(rightClick(trap)).toEqual([{ kind: "token", document: trap, token: null }]);
    expect(rightClick(goblin)).toEqual([{ kind: "token", document: goblin, token: null }]);
  });
});
