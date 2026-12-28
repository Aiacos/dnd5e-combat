import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { declaredTargets, nameReadable, orderStack, stackStep } from "../module/scripts/core/table/menu-stack.mjs";

/** Spec MNU-101 to MNU-107: what lies under the pointer, who may see it, and what a portrait tells. */
describe("MNU-101: the order of the portraits", () => {
  const ids = list => list.map(e => e.id);
  it("the one under the pointer, then elevation, then sort, highest first", () => {
    const list = [{ id: "floor", elevation: 0, sort: 1 }, { id: "table", elevation: 0, sort: 5 }, { id: "bird", elevation: 30 }];
    expect(ids(orderStack(list))).toEqual(["bird", "table", "floor"]);
    expect(ids(orderStack(list, "floor"))).toEqual(["floor", "bird", "table"]);
  });
  it("equal elements keep their order", () => {
    expect(ids(orderStack([{ id: "a" }, { id: "b" }, { id: "c" }], "none"))).toEqual(["a", "b", "c"]);
  });
});

describe("MNU-130: what a neighbour declares", () => {
  it("an id, a name and entries(); the first of an id wins; anything else is left out", () => {
    const ok = { id: "a", name: "Chest", entries: () => [] };
    const bad = [null, {}, { ...ok, id: 3 }, { ...ok, id: "b", name: "" }, { ...ok, id: "c", entries: [] }, { ...ok, name: "Twin" }];
    expect(declaredTargets([ok, ...bad])).toEqual([ok]);
  });
});

describe("MNU-122: Up and Down in the column", () => {
  it("the next, the previous, round the ends; any other key moves nothing", () => {
    expect([0, 1, 2].map(i => stackStep(i, 3, "ArrowDown"))).toEqual([1, 2, 0]);
    expect([0, 1, 2].map(i => stackStep(i, 3, "ArrowUp"))).toEqual([2, 0, 1]);
    expect(stackStep(-1, 3, "ArrowDown")).toBe(1);
    expect(stackStep(0, 0, "ArrowDown")).toBeNull();
    for ( const key of ["Enter", " ", "ArrowLeft", "s"] ) expect(stackStep(0, 3, key)).toBeNull();
  });
});

describe("MNU-105: who reads a name", () => {
  it("everyone only when Foundry shows it to everyone (hover 30, always 50)", () => {
    for ( const [mode, readable] of [[0, false], [10, false], [20, false], [30, true], [40, false], [50, true]] ) {
      expect(nameReadable({ displayName: mode })).toBe(readable);
      expect(nameReadable({ displayName: mode, owner: true })).toBe(true);
      expect(nameReadable({ displayName: mode, isGM: true })).toBe(true);
      expect(nameReadable({ displayName: mode, owner: true, veiled: true })).toBe(false);
    }
  });
});

const on = { portraits: true, column: false, empty: new Set() };
vi.mock("../module/scripts/ui/actor-menu.mjs", () => ({ menuPortraitsOn: () => on.portraits }));
vi.mock("../module/scripts/ui/stack-unfold-on.mjs", () => ({ unfoldOn: () => !!on.pile }));
vi.mock("../module/scripts/ui/menu-hud-column.mjs", () => ({ hasHudColumn: () => on.column }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key }));
const { veiledTokens } = await import("../module/scripts/runtime/table/shown-name.mjs");
vi.mock("../module/scripts/ui/menu-target.mjs", () => ({
  tokenTarget: (document, token) => ({ kind: "token", document, token }),
  doorTarget: (wall, token) => ({ kind: "door", document: wall.document, wall, token }),
  entriesOf: target => (on.empty.has(target.document?.id ?? target.id) ? [] : [{ label: "x" }])
}));

describe("MNU-101 to MNU-107: what is offered", () => {
  const kept = Object.fromEntries(["game", "canvas", "Hooks", "CONST", "CONFIG", "PIXI", "foundry"].map(k => [k, globalThis[k]]));
  let M;
  let tokens;
  let doors;
  const token = (id, extra={}, doc={}) => {
    const t = { visible: true, renderable: true, interactive: true, x: 0, y: 0, hitArea: { contains: (x, y) => (x >= 0) && (x < 100) && (y >= 0) && (y < 100) }, ...extra };
    t.document = { id, uuid: `Token.${id}`, name: id, elevation: 0, sort: 0, displayName: 0, texture: { src: `${id}.webp` }, object: t, ...doc };
    tokens.push(t);
    return t.document;
  };
  const door = (id, { visible=true, type=1, ds=0 }={}) => {
    const wall = { isDoor: true, document: { id, uuid: `Wall.${id}`, door: type, ds },
      doorControl: { visible, renderable: true, x: 40, y: 40, hitArea: { contains: (x, y) => (Math.abs(x) < 20) && (Math.abs(y) < 20) } } };
    doors.push(wall);
    return wall;
  };
  const at = { x: 45, y: 45 };
  const ids = stack => stack.map(t => t.document?.id ?? t.id);
  const T = (doc, me=null) => ({ kind: "token", document: doc, token: me });

  beforeAll(async () => {
    globalThis.CONST = { WALL_DOOR_TYPES: { NONE: 0, DOOR: 1, SECRET: 2 }, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1, LOCKED: 2 } };
    globalThis.CONFIG = { Token: { documentClass: { DEFAULT_ICON: "mystery.svg" } } };
    globalThis.PIXI = { Rectangle: class {} };
    globalThis.foundry = { utils: { escapeHTML: t => t.replaceAll("<", "&lt;") }, helpers: { media: { VideoHelper: { hasVideoExtension: src => src.endsWith(".webm") } } } };
    M = await import("../module/scripts/ui/menu-stack.mjs");
  });
  afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
  beforeEach(() => {
    tokens = []; doors = [];
    Object.assign(on, { portraits: true, column: false, listen: null, pile: false });
    globalThis.Hooks = { callAll: (hook, ...args) => { if ( hook === "dnd5e-combat.pointTargets" ) on.listen?.(...args); } }; veiledTokens.clear(); on.empty.clear();
    globalThis.game = { user: { isGM: true, can: () => true }, paused: false };
    globalThis.canvas = { tokens: { controlled: [], quadtree: { getObjects: (_, { collisionTest }) => new Set(tokens.filter(t => collisionTest({ t }))) } },
      walls: { get doors() { return doors; } } };
  });

  it("the dynamic stack on: no portrait where a creature is among the elements; a door over a neighbour's element keeps its own", () => {
    const low = token("low"), high = token("high", {}, { elevation: 20 });
    const wall = door("d");
    on.listen = targets => { targets.push({ id: "chest", name: "Chest", entries: () => [{ label: "x" }] }); };
    const gate = { kind: "door", document: wall.document, wall, token: null };
    expect(ids(M.stackOf(at, T(high)))).toEqual(["high", "low", "d", "chest"]);
    on.pile = true;
    expect(M.stackOf(at, T(high))).toEqual([]);
    expect(M.stackOf(at, T(low))).toEqual([]);
    expect(M.stackOf(at, gate)).toEqual([]);
    // The element below one with no menu is still reached (MNU-106): the pile changes what is shown, not what a press opens.
    on.empty.add("high");
    expect(M.targetBelow(at, T(high), () => true)?.document).toBe(low);
    // No creature under the pointer: nothing unfolds there, the portraits stay.
    tokens.length = 0;
    expect(ids(M.stackOf(at, gate))).toEqual(["d", "chest"]);
    // Nor with traps alone (STK-81, STK-90): an object the engine does not pilot is no creature.
    const object = { flags: { "dnd5e-combat": { object: true } } };
    const spikes = token("spikes", {}, object);
    token("pit", {}, object);
    expect(ids(M.stackOf(at, T(spikes)))).toEqual(["spikes", "pit", "d", "chest"]);
    token("hero");
    expect(M.stackOf(at, T(spikes))).toEqual([]);
  });

  it("a declared element that is a token wears that token's own image, only while this client draws it, and never beside the token itself (STK-99)", () => {
    const spikes = token("spikes", { interactive: false, mesh: { visible: true } });
    const give = { id: "trap", name: "Trap", icon: "fa-solid fa-burst", token: spikes, entries: () => [{ label: "x" }] };
    on.listen = targets => { targets.push(give); };
    const hero = token("hero");
    const shown = () => M.portraitOf(M.stackOf(at, T(hero)).at(-1));
    expect(shown()).toEqual({ name: "Trap", img: "spikes.webp" });
    // Not drawn for this user, or its module draws no image: the declared look, and nothing tells there is a token.
    spikes.object.mesh.visible = false;
    expect(shown()).toEqual({ name: "Trap", icon: "fa-solid fa-burst" });
    Object.assign(spikes.object, { visible: false, mesh: { visible: true } });
    expect(shown()).toEqual({ name: "Trap", icon: "fa-solid fa-burst" });
    // This user may point at the token: it has its own portrait, the declaration adds none.
    Object.assign(spikes.object, { visible: true, interactive: true });
    expect(ids(M.stackOf(at, T(hero)))).toEqual(["hero", "spikes"]);
  });
  it("a flyer over a creature over a door: three, the pointed one first; a token elsewhere is not there", () => {
    const low = token("low"), high = token("high", {}, { elevation: 20 });
    token("away", { x: 500 });
    door("d");
    expect(ids(M.stackOf(at, T(high)))).toEqual(["high", "low", "d"]);
    expect(ids(M.stackOf(at, T(low)))).toEqual(["low", "high", "d"]);
    const target = T(high);
    expect(M.stackOf(at, target)[0]).toBe(target);   // the chosen one is recognised by identity
  });
  it("equal elevation and sort: the reader gives the token drawn on top first — the later one of the layer, as Foundry draws and hovers them", () => {
    const first = token("first"), second = token("second"), third = token("third");
    // The quadtree keeps no such order: here it answers first, second, third; the layer (bottom to top) says second, first, third.
    canvas.tokens.placeables = [second, first, third].map(d => d.object);
    expect(M.tokensAt(at).map(t => t.document.id)).toEqual(["third", "first", "second"]);
    // The portraits: the pointed one first, then from the top.
    expect(ids(M.stackOf(at, T(first)))).toEqual(["first", "third", "second"]);
    // Elevation and sort still come first (core/table/menu-stack.mjs): the layer's order only settles what they leave equal.
    const high = token("high", {}, { elevation: 20 });
    canvas.tokens.placeables = [high, second, first, third].map(d => d.object);
    expect(ids(M.stackOf(at, T(first)))).toEqual(["first", "high", "third", "second"]);
  });
  it("alone, on a square, or with the setting off: nothing", () => {
    const one = token("one");
    expect(M.stackOf(at, T(one))).toEqual([]);
    token("two");
    expect(M.stackOf(at, { kind: "square", point: at, token: null })).toEqual([]);
    expect(M.stackOf(at, T(one))).toHaveLength(2);
    on.portraits = false;
    expect(M.stackOf(at, T(one))).toEqual([]);
    expect(M.targetBelow(at, T(one), () => true)).toBeNull();
  });
  it("what this user does not see is not counted: alone with it, no portrait at all", () => {
    game.user.isGM = false;
    const one = token("one");
    token("hidden", { visible: false });
    token("culled", { renderable: false });
    token("inert", { interactive: false });
    token("secret", {}, { isSecret: true });
    door("unseen", { visible: false });
    door("secretDoor", { type: 2 });
    expect(M.stackOf(at, T(one, one))).toEqual([]);
  });
  it("a door for a player: not without the right, not while paused; the GM keeps it, a secret one too", () => {
    const one = token("one");
    door("d");
    game.user.isGM = false;
    expect(M.stackOf(at, T(one, one))).toHaveLength(2);
    game.paused = true;
    expect(M.stackOf(at, T(one, one))).toEqual([]);
    game.paused = false;
    game.user.can = () => false;
    expect(M.stackOf(at, T(one, one))).toEqual([]);
    game.user.isGM = true;
    doors[0].document.door = 2;
    expect(M.stackOf(at, T(one, one))).toHaveLength(2);
  });
  it("several tokens selected: a door's menu lists no token (MNU-70)", () => {
    token("one");
    const wall = door("d");
    canvas.tokens.controlled = [{}, {}];
    expect(M.stackOf(at, { kind: "door", document: wall.document, wall, token: null })).toEqual([]);
  });
  it("nothing to offer: no portrait, unless the Token HUD column has something", () => {
    const one = token("one");
    token("mute");
    on.empty.add("mute");
    expect(M.stackOf(at, T(one))).toEqual([]);
    on.column = true;
    expect(M.stackOf(at, T(one))).toHaveLength(2);
  });
  it("the next one below: the first with a menu that this press opens (MNU-106)", () => {
    const own = token("own", {}, { elevation: 30 });
    token("mute", {}, { elevation: 20 });
    token("refused", {}, { elevation: 10 });
    token("low");
    on.empty.add("own"); on.empty.add("mute");
    const below = M.targetBelow(at, T(own, own), t => t.document.id !== "refused");
    expect(below.document.id).toBe("low");
    expect(below.token).toBe(own);
    expect(M.targetBelow(at, T(own, own), () => false)).toBeNull();
  });
  it("a token gone or hidden since is no longer offered (MNU-107)", () => {
    const one = token("one");
    expect(M.targetOffered(T(one))).toBe(true);
    one.object.visible = false;
    expect(M.targetOffered(T(one))).toBe(false);
    one.object = null;
    expect(M.targetOffered(T(one))).toBe(false);
  });
  describe("MNU-112: a right-click on a portrait", () => {
    let calls;
    const element = tag => ({ tag, dataset: {}, listeners: {}, children: [], classList: { add() {} }, setAttribute() {}, append(...c) { this.children.push(...c); },
      addEventListener(name, fn) { this.listeners[name] = fn; } });
    const press = (button, name) => {
      const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
      button.listeners[name](event);
      expect(event.preventDefault).toHaveBeenCalled();   // never the browser's own menu
    };
    const column = async stack => {
      const { buildPortraits } = await import("../module/scripts/ui/menu-portraits.mjs");
      calls = [];
      return buildPortraits(stack, stack[0], { pick: t => calls.push(["pick", t]), select: t => calls.push(["select", t]), point() {} }).children;
    };
    beforeEach(() => { globalThis.document = { createElement: element }; });
    afterAll(() => { delete globalThis.document; });

    it("selects the creature, the chosen portrait's too, and the tooltip says so; the left click is as before", async () => {
      const stack = [T(token("a", {}, { isOwner: true })), T(token("<b>", {}, { isOwner: true }))];
      const buttons = await column(stack);
      expect(buttons[1].dataset.tooltipHtml).toBe("&lt;b><br>Menu.PortraitSelectionner");
      press(buttons[1], "contextmenu"); press(buttons[0], "contextmenu"); press(buttons[1], "click"); press(buttons[0], "click");
      expect(calls).toEqual([["select", stack[1]], ["select", stack[0]], ["pick", stack[1]]]);
    });
    it("does nothing, and says nothing, on a creature not owned, a door or a neighbour's element", async () => {
      const wall = door("d");
      const stack = [T(token("other")), { kind: "door", document: wall.document, wall }, { kind: "declared", id: "chest", declared: { name: "Chest" } }];
      for ( const button of await column(stack) ) {
        expect(button.dataset.tooltipHtml).toBeUndefined();
        press(button, "contextmenu");
      }
      expect(calls).toEqual([]);
    });
    it("the GM keeps the portrait of a creature the one just selected does not see, and may select it; a player does not", async () => {
      const low = token("low", {}, { isOwner: true });
      const high = token("high", {}, { isOwner: true });
      const shown = M.stackOf(at, T(low));
      high.object.visible = false;
      const stack = M.stackOf(at, T(low, low), shown);
      expect(ids(stack)).toEqual(["low", "high"]);
      expect(M.targetOffered(stack[1])).toBe(true);
      press((await column(stack))[1], "contextmenu");
      expect(calls).toEqual([["select", stack[1]]]);
      high.object = null;
      expect(M.targetOffered(stack[1])).toBe(false);
      high.object = tokens[1];
      expect(M.stackOf(at, T(low, low))).toEqual([]);   // a menu opened anew: as before
      game.user.isGM = false;
      expect(M.stackOf(at, T(low, low), shown)).toEqual([]);
    });
    it("does nothing on one's own creature that left the scene's view since", async () => {
      const own = token("own", {}, { isOwner: true });
      const [button] = await column([T(own)]);
      own.object.visible = false;
      press(button, "contextmenu");
      expect(calls).toEqual([]);
    });
  });
  it("a portrait is the token's image, an icon for a video, the silhouette for a creature not seen", () => {
    const one = token("one");
    expect(M.portraitOf(T(one))).toEqual({ name: "one", img: "one.webp" });
    const film = token("film", {}, { texture: { src: "film.webm" } });
    expect(M.portraitOf(T(film))).toEqual({ name: "film", icon: "fa-solid fa-user" });
    game.user.isGM = false;
    expect(M.portraitOf(T(one)).name).toBe("Menu.Creature");
    one.isOwner = true;
    veiledTokens.add("one");
    expect(M.portraitOf(T(one))).toEqual({ name: "Menu.Creature", img: "mystery.svg" });
  });
  it("declared elements come after tokens and doors, or by their elevation; the hook gets the acting token and the point (MNU-130)", () => {
    const one = token("one", {}, { elevation: 10 });
    door("d");
    const calls = [];
    const chest = { id: "chest", name: "Chest", img: "chest.webp", entries: () => [] };
    on.listen = (targets, context) => { calls.push(context); targets.push(chest, { id: "lamp", name: "Lamp", icon: "fa-lamp", elevation: 20, entries: () => [] }); };
    const stack = M.stackOf(at, T(one, one));
    expect(ids(stack)).toEqual(["one", "lamp", "d", "chest"]);
    expect(calls[0]).toEqual({ token: one, point: at });
    expect(stack.slice(1).map(M.portraitOf)).toEqual([{ name: "Lamp", icon: "fa-lamp" }, { name: "Menu.Porte", icon: "fa-solid fa-door-closed" }, { name: "Chest", img: "chest.webp" }]);
    on.empty.add("chest"); on.empty.add("lamp");
    expect(ids(M.stackOf(at, T(one, one)))).toEqual(["one", "d"]);
  });
  it("a declared element its module no longer declares is gone (MNU-107); the setting off, the hook is not even called", () => {
    const one = token("one");
    let calls = 0;
    on.listen = targets => { calls++; targets.push({ id: "chest", name: "Chest", entries: () => [] }); };
    const chest = M.stackOf(at, T(one))[1];
    expect(M.targetOffered(chest)).toBe(true);
    on.listen = () => { calls++; };
    expect(M.targetOffered(chest)).toBe(false);
    calls = 0;
    on.portraits = false;
    expect(M.stackOf(at, T(one))).toEqual([]);
    expect(calls).toBe(0);
  });
  it("a locked door looks closed: its portrait does not say it is locked", () => {
    const icon = ds => M.portraitOf({ kind: "door", document: { ds } }).icon;
    expect(icon(2)).toBe(icon(0));
    expect(icon(1)).not.toBe(icon(0));
  });
});
