/** Spec MNU-112: a right-click on a portrait, from the open menu to the menu that takes its place (ui/pointer-menu.mjs). */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

let drawn, stackCalls, hooks, frame;
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key }));
vi.mock("../module/scripts/ui/actor-menu.mjs", () => ({ offensiveInRed: () => false }));
vi.mock("../module/scripts/ui/hitchance.mjs", () => ({ hideHitChance() {} }));
vi.mock("../module/scripts/ui/menu-entries-place.mjs", () => ({ doorEntries: () => [], groundEntries: () => [] }));
vi.mock("../module/scripts/ui/menu-hud-column.mjs", () => ({ buildHudColumn: () => null, forgetHudColumn() {}, hasHudColumn: () => false }));
vi.mock("../module/scripts/ui/menu-outline.mjs", () => ({ clearMenuOutline() {}, outlinePointed() {}, outlineTarget() {} }));
vi.mock("../module/scripts/ui/menu-portraits.mjs", () => ({ buildTargetName: () => element(), portraitKey: () => null,
  buildPortraits: (stack, target, on) => { drawn.push({ stack, target, on }); return element(); } }));
vi.mock("../module/scripts/ui/menu-stack.mjs", () => ({ targetOffered: () => true,
  stackOf: (spot, target, shown) => { stackCalls.push({ spot, shown }); return [target, { kind: "door" }]; } }));
vi.mock("../module/scripts/ui/menu-target.mjs", () => ({ entriesOf: () => [{ label: "x", icon: "" }], menuOf: () => ({ entries: [{ label: "x", icon: "" }], hidden: false }),
  tokenTarget: (document, token) => ({ kind: "token", document, token }) }));
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ actingToken: () => null, exclusive: fn => fn() }));
vi.mock("../module/scripts/ui/pointer-mouse.mjs", () => ({ clearPreview() {}, previewMenuAttack() {}, refusalFor: () => null }));
vi.mock("../module/scripts/ui/quick-conditions.mjs", () => ({ buildQuickConditionsDrawer: () => null }));
vi.mock("../module/scripts/ui/theme.mjs", () => ({ applyTheme() {} }));

function element() {
  return { style: {}, dataset: {}, classList: { add() {}, contains: () => false }, isConnected: true, offsetWidth: 10, offsetHeight: 10, append() {}, prepend() {}, remove() {},
    setAttribute() {}, addEventListener() {}, querySelector: () => element.text };
}
element.text = { textContent: "", scrollIntoView() {} };

const names = ["document", "window", "canvas", "Hooks", "PIXI"];
const kept = Object.fromEntries(names.map(k => [k, globalThis[k]]));
afterAll(() => { for ( const k of names ) { if ( kept[k] === undefined ) delete globalThis[k]; else globalThis[k] = kept[k]; } });

const M = await import("../module/scripts/ui/pointer-menu.mjs");
const point = { clientX: 300, clientY: 200 };
const creature = (id, { controls=true, level="ground" }={}) => {
  const doc = { id, _source: { level } };
  doc.object = { controlled: false, control: vi.fn(() => { if ( controls ) doc.object.controlled = true; return controls; }) };
  return doc;
};
const target = document => ({ kind: "token", document, token: null });
/** The menu of a stack of two opened by a click, then a right-click on the portrait of `document`. */
const rightClick = document => {
  const stack = [target(creature("first")), target(document)];
  M.openTargetMenu(point, stack[0], stack);
  drawn.at(-1).on.select(stack[1]);
  return stack;
};

beforeEach(() => {
  M.closeMenu();
  drawn = []; stackCalls = []; hooks = []; frame = [];
  globalThis.PIXI = { UPDATE_PRIORITY: { UTILITY: -50 } };
  globalThis.document = { createElement: element, body: { append() {} } };
  globalThis.window = { innerWidth: 1000, innerHeight: 800 };
  globalThis.Hooks = { once: (hook, fn) => hooks.push({ hook, fn }) };
  let pan = 0;   // the map moves between two readings of the same point of the window
  globalThis.canvas = { level: { id: "ground" }, hud: {}, app: { ticker: { addOnce: fn => frame.push(fn) } }, canvasCoordinatesFromClient: ({ x, y }) => ({ x: x + (500 * pan), y: y + (500 * pan++) }) };
});

describe("MNU-112: a right-click on a portrait of the open menu", () => {
  it("selects the creature alone, and the menu is its own, with the portraits it had", () => {
    const low = creature("low");
    const stack = rightClick(low);
    expect(low.object.control).toHaveBeenCalledWith({ releaseOthers: true });
    expect(drawn.at(-1).target).toMatchObject({ document: low, token: low });
    expect(stackCalls).toEqual([{ spot: { x: 300, y: 200 }, shown: stack }]);
  });
  it("the map moved since: the next one still reads the portraits where the first click was", () => {
    rightClick(creature("low"));
    drawn.at(-1).on.select(target(creature("again")));
    expect(stackCalls.map(c => c.spot)).toEqual([{ x: 300, y: 200 }, { x: 300, y: 200 }]);
  });
  it("Foundry refuses the selection: the menu stays as it is", () => {
    rightClick(creature("low", { controls: false }));
    expect(drawn).toHaveLength(1);
    expect(M.menu).not.toBeNull();
  });
  it("on another level: closed, then back once Foundry views it", () => {
    const high = creature("high", { level: "upstairs" });
    rightClick(high);
    expect([drawn.length, M.menu]).toEqual([1, null]);
    canvas.level = { id: "upstairs" };
    expect(hooks.map(h => h.hook)).toEqual(["canvasReady"]);
    hooks[0].fn();
    expect(drawn).toHaveLength(1);   // the tokens drawn there have no click area before the first frame
    frame[0]();
    expect(drawn.at(-1).target).toMatchObject({ document: high, token: high });
  });
  it("opposite: another view came instead, or it is no longer selected: no menu", () => {
    const high = creature("high", { level: "upstairs" });
    rightClick(high);
    canvas.level = { id: "cellar" };
    hooks[0].fn();
    frame[0]();
    canvas.level = { id: "upstairs" };
    high.object.controlled = false;
    frame[0]();
    expect([drawn.length, M.menu]).toEqual([1, null]);
  });
});
