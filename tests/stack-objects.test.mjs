import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { MODULE_ID } from "../module/scripts/constants.mjs";
import { chipAlpha, chipBadge, OBJECT_CHOICES, openingPick, pileOf, rectangleDrops, standingOn } from "../module/scripts/core/table/stack-objects.mjs";

/** Spec STACK.md STK-90 to STK-98: an object the engine does not pilot (a trap token) in the dynamic stack. */
const ids = list => list.map(e => e.id);
const trap = { id: "trap", elevation: 0, sort: 50, token: {}, object: true };
const guard = { id: "guard", elevation: 0, sort: 0, token: {}, object: false };
const flier = { id: "flier", elevation: 10, sort: 0, token: {}, object: false };
const chest = { id: "chest", elevation: -Infinity, thing: {} };
const door = { id: "door", elevation: -Infinity, thing: {} };

describe("an object in a pile", () => {
  it("is the lowest, whatever its elevation and sort, under the things too (STK-90)", () => {
    expect(ids(pileOf([trap, flier, guard]))).toEqual(["trap", "guard", "flier"]);
    expect(ids(pileOf([{ ...trap, elevation: 30 }, guard, door, chest]))).toEqual(["trap", "chest", "door", "guard"]);
  });
  it("opposite: with no object, the order is the menu's portraits read from the bottom", () => {
    expect(ids(pileOf([flier, guard, chest]))).toEqual(["chest", "guard", "flier"]);
  });
  it("a pile needs a creature: two traps, a trap on a chest are none; a creature on a trap is one", () => {
    expect(pileOf([trap, { ...trap, id: "other" }])).toEqual([]);
    expect(pileOf([trap, chest])).toEqual([]);
    expect(pileOf([guard])).toEqual([]);
    expect(ids(pileOf([trap, guard]))).toEqual(["trap", "guard"]);
  });
  it("the column stands on the lowest creature, never on the object (STK-91)", () => {
    expect(standingOn(pileOf([trap, chest, flier, guard])).id).toBe("guard");
  });
  it("is not the chip picked on opening, even when Foundry has it under the pointer (STK-94)", () => {
    const items = pileOf([trap, guard, flier]);
    expect(items[openingPick(items, 0)].id).toBe("flier");
    expect(items[openingPick(items, 1)].id).toBe("guard");
    expect(items[openingPick(items, -1)].id).toBe("flier");
    const things = pileOf([trap, guard, chest]);
    expect(things[openingPick(things, ids(things).indexOf("chest"))].id).toBe("chest");
  });
  it("its chip is faded while its token is hidden; a hidden creature's is not (STK-93)", () => {
    expect(chipAlpha({ object: true, hidden: true })).toBe(0.5);
    expect(chipAlpha({ object: true, hidden: false })).toBe(1);
    expect(chipAlpha({ object: false, hidden: true })).toBe(1);
  });
  it("its badge is the first one given whole, an image and a label; none otherwise (STK-100)", () => {
    const badge = { img: "state.svg", label: "Disarmed" };
    expect(chipBadge([])).toBeNull();
    expect(chipBadge([null, {}, { img: "a.svg" }, { label: "Armed" }, { img: "", label: "Armed" }, { img: "a.svg", label: " " }, { img: 3, label: "Armed" }])).toBeNull();
    expect(chipBadge([{ img: "a.svg" }, { ...badge, other: 1 }, { img: "b.svg", label: "Armed" }])).toEqual(badge);
  });
  it("each choice is switched in one place", () => {
    const other = { ...OBJECT_CHOICES, chip: false, hiddenAlpha: 1, pickedOnOpening: true, lockedInRectangle: true };
    expect(pileOf([trap, guard], other)).toEqual([]);
    expect(ids(pileOf([trap, guard, flier], other))).toEqual(["guard", "flier"]);
    expect(openingPick([trap, guard], 0, other)).toBe(0);
    expect(chipAlpha({ object: true, hidden: true }, other)).toBe(1);
    expect(rectangleDrops({ before: new Set(), after: [trap, guard], locked: t => t === trap }, other)).toEqual([]);
  });
});

describe("the selection rectangle (STK-97)", () => {
  const locked = t => t === trap;
  const drops = (before, after, adding=false) => rectangleDrops({ before: new Set(before), after, adding, locked });
  it("lets go of the locked objects it took", () => {
    expect(drops([], [guard, trap])).toEqual([trap]);
    expect(drops([trap], [guard, trap])).toEqual([trap]);
    expect(drops([], [trap])).toEqual([trap]);
    expect(drops([], [guard, flier])).toEqual([]);
  });
  it("with Shift, an object selected before is kept", () => {
    expect(drops([trap], [trap, guard], true)).toEqual([]);
    expect(drops([guard], [guard, trap], true)).toEqual([trap]);
  });
  it("a rectangle that changed nothing (cancelled) lets go of nothing", () => {
    expect(drops([guard, trap], [guard, trap])).toEqual([]);
  });
});

const world = { unfold: true, aim: null, under: [] };
const listeners = {};
vi.mock("../module/scripts/ui/pointer.mjs", () => ({ get targeting() { return world.aim; }, picking: null }));
vi.mock("../module/scripts/ui/stack-unfold-on.mjs", () => ({ unfoldOn: () => world.unfold }));
vi.mock("../module/scripts/ui/menu-stack.mjs", () => ({ tokensAt: () => [...world.under] }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => { if ( hook === "ready" ) handler(); } }));
const saved = Object.fromEntries(["document", "canvas", "game"].map(k => [k, globalThis[k]]));
globalThis.document = { addEventListener: (type, handler) => { listeners[type] = handler; } };
const { aimOver, givesWay, neverAimedAt, registerStackObjects } = await import("../module/scripts/ui/stack-objects.mjs");
registerStackObjects();
afterAll(() => { for ( const [k, v] of Object.entries(saved) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });

describe("an object and the mouse", () => {
  const token = (id, custom=null, more={}) => {
    const t = { id, isTargeted: false, setTarget: vi.fn(), release: vi.fn(), document: { id, elevation: 0, sort: 0, flags: {}, ...more,
      actor: { type: "npc", system: { details: { type: custom ? { value: "custom", custom } : { value: "humanoid" } } } } } };
    return t;
  };
  let spikes, hero;
  const view = {};
  beforeEach(() => {
    spikes = token("spikes", "Trap", { sort: 50, locked: true });
    hero = token("hero");
    Object.assign(world, { unfold: true, aim: {}, under: [spikes, hero] });
    globalThis.canvas = { ready: true, mousePosition: { x: 0, y: 0 }, app: { view }, controls: { select: { active: false } },
      tokens: { active: true, hover: spikes, controlled: [], setTargets: vi.fn() } };
    globalThis.game = { keyboard: { hasFocus: false }, user: { targets: new Set() }, keybindings: { get: () => [{ key: "KeyT", modifiers: [] }] } };
  });
  const key = (more={}) => { const e = { code: "KeyT", target: null, stopImmediatePropagation: vi.fn(), preventDefault: vi.fn(), ...more }; listeners.keydown(e); return e; };

  it("an aim reads the creature standing on it, nothing when it is alone (STK-95)", () => {
    expect(aimOver(spikes.document)).toBe(hero.document);
    expect(aimOver(hero.document)).toBe(hero.document);
    expect(aimOver(null)).toBeNull();
    world.under = [spikes];
    expect(aimOver(spikes.document)).toBeNull();
  });
  it("opposite: no aim open, or the setting off (STK-01), the token Foundry has there", () => {
    world.aim = null;
    expect(aimOver(spikes.document)).toBe(spikes.document);
    Object.assign(world, { aim: {}, unfold: false });
    expect(aimOver(spikes.document)).toBe(spikes.document);
    expect(neverAimedAt(spikes.document)).toBe(false);
  });
  it("the engine's object flag alone counts too, with no pilot found; a creature does not", () => {
    expect(neverAimedAt(token("weapon", null, { flags: { [MODULE_ID]: { object: true } }, getFlag: () => null }).document)).toBe(true);
    expect(neverAimedAt(hero.document)).toBe(false);
  });
  it("the target key takes the creature, and Foundry never sees that press (STK-96)", () => {
    const e = key({ shiftKey: true });
    expect(e.stopImmediatePropagation).toHaveBeenCalled();
    expect(hero.setTarget).toHaveBeenCalledWith(true, { releaseOthers: false });
    expect(spikes.setTarget).not.toHaveBeenCalled();
    world.under = [spikes];
    expect(key().stopImmediatePropagation).toHaveBeenCalled();
  });
  it("opposite: a creature hovered, another key, a field being typed in, an object already targeted: Foundry's", () => {
    for ( const more of [{ code: "KeyR" }, { ctrlKey: true }, { repeat: true }, { target: { tagName: "INPUT", type: "text" } }] ) expect(key(more).stopImmediatePropagation).not.toHaveBeenCalled();
    spikes.isTargeted = true;
    expect(key().stopImmediatePropagation).not.toHaveBeenCalled();
    canvas.tokens.hover = hero;
    expect(key().stopImmediatePropagation).not.toHaveBeenCalled();
  });
  describe("marked attackable (STK-103, STK-104)", () => {
    beforeEach(() => { spikes.document.flags = { [MODULE_ID]: { attackable: true } }; });
    it("alone, an aim reads it; it still gives way", () => {
      world.under = [spikes];
      expect(aimOver(spikes.document)).toBe(spikes.document);
      expect(neverAimedAt(spikes.document)).toBe(false);
      expect(givesWay(spikes.document)).toBe(true);
    });
    it("a creature standing on it comes first; opposite: the mark on a creature changes nothing", () => {
      expect(aimOver(spikes.document)).toBe(hero.document);
      hero.document.flags = { [MODULE_ID]: { attackable: true } };
      expect(givesWay(hero.document)).toBe(false);
      expect(aimOver(spikes.document)).toBe(hero.document);
    });
    it("an object that is not marked, drawn above one that is: the marked one", () => {
      const plate = token("plate", "Trap", { sort: 90 });
      world.under = [plate, spikes];
      expect(aimOver(plate.document)).toBe(spikes.document);
      spikes.document.flags = {};
      expect(aimOver(plate.document)).toBeNull();
    });
    it("the target key: the creature on it; alone, Foundry's own", () => {
      expect(key().stopImmediatePropagation).toHaveBeenCalled();
      expect(hero.setTarget).toHaveBeenCalledWith(true, { releaseOthers: true });
      world.under = [spikes];
      expect(key().stopImmediatePropagation).not.toHaveBeenCalled();
    });
    it("a rectangle drawn to target keeps it", () => {
      listeners.pointerdown({ button: 0, target: view });
      canvas.controls.select.active = true;
      listeners.pointermove({});
      game.user.targets = new Set([hero, spikes]);
      listeners.pointerup({ shiftKey: false });
      expect(canvas.tokens.setTargets).not.toHaveBeenCalled();
    });
  });
  it("a drawn rectangle releases the locked trap, not an unlocked one; a plain click releases nothing (STK-97)", () => {
    const draw = drawn => {
      listeners.pointerdown({ button: 0, target: view });
      canvas.controls.select.active = drawn;
      listeners.pointermove({});
      canvas.tokens.controlled = [hero, spikes];
      listeners.pointerup({ shiftKey: false });
      canvas.tokens.controlled = [];
    };
    draw(false);
    expect(spikes.release).not.toHaveBeenCalled();
    draw(true);
    expect(spikes.release).toHaveBeenCalledTimes(1);
    expect(hero.release).not.toHaveBeenCalled();
    spikes.document.locked = false;
    draw(true);
    expect(spikes.release).toHaveBeenCalledTimes(1);
  });
  it("a rectangle drawn to target leaves the trap out (STK-96)", () => {
    listeners.pointerdown({ button: 0, target: view });
    canvas.controls.select.active = true;
    listeners.pointermove({});
    game.user.targets = new Set([hero, spikes]);
    listeners.pointerup({ shiftKey: false });
    expect(canvas.tokens.setTargets).toHaveBeenCalledWith(["hero"], { mode: "replace" });
  });
});

describe("where the rule is asked", () => {
  const read = path => readFileSync(new URL(`../module/scripts/${path}`, import.meta.url), "utf8");
  it("one predicate for the combats and for the pile", () => {
    expect(read("adapter/turn/object-combatants.mjs")).toContain("export const neverCombatant = isUnpilotedObject;");
    expect(read("ui/stack-unfold.mjs")).toContain("isUnpilotedObject(t.document)");
  });
  it("the mouse's one reader and the click attack ask it (STK-95)", () => {
    expect(read("ui/pointer-mouse.mjs")).toContain("aimOver(aimedToken(");
    expect(read("ui/click-attack.mjs")).toContain("neverAimedAt(doc)");
  });
});
