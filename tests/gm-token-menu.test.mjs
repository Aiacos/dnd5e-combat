import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from "vitest";

/**
 * Issue #470 (MNU-67, MNU-69, MNU-70): the menu of a token read through the engine's own entry builders (`menuEntriesFor`, what
 * `api.ui.tokenMenu` calls) with no token in hand; the hook `tokenMenu` is fired for real, the engine's own listener included.
 */
const HOOK = "dnd5e-combat.tokenMenu";
const listeners = new Map();
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", async importOriginal => ({ ...(await importOriginal()),
  route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
// The weapons of the token in hand, given by the test; the real reader otherwise.
const armed = vi.hoisted(() => ({ weapons: null }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", async importOriginal => { const real = await importOriginal(); return { ...real, weaponAttacks: actor => armed.weapons ?? real.weaponAttacks(actor) }; });

const kept = Object.fromEntries(["Hooks", "foundry", "game", "canvas", "CONFIG", "CONST", "ui"].map(k => [k, globalThis[k]]));
let menuEntriesFor, handlessTokenEntries;
const scene = { id: "scene" };
const seen = [];
let sheetOpened = 0;

const target = { id: "npc", name: "Bandit", parent: scene, isOwner: true, flags: {}, getFlag: () => undefined };
target.object = { document: target, control: vi.fn() };
target.actor = { type: "npc", name: "Bandit", uuid: "Actor.npc", isOwner: true, statuses: new Set(), items: [], effects: [], appliedEffects: [],
  flags: {}, getFlag: () => undefined, system: { attributes: {} }, testUserPermission: () => true, sheet: { render: () => { sheetOpened++; } } };

beforeAll(async () => {
  globalThis.Hooks = { on() {}, once() {}, call: () => true, callAll: (hook, ...args) => { for ( const fn of listeners.get(hook) ?? [] ) fn(...args); } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false } };
  globalThis.CONFIG = { specialStatusEffects: {} };
  globalThis.game = { user: { isGM: true, id: "gm" }, users: [], modules: new Map(), i18n: { localize: k => k, format: k => k, has: () => true },
    settings: { get: () => true, register() {}, settings: new Map() } };
  globalThis.canvas = { ready: true, scene, tokens: { controlled: [] }, hud: { token: { bind: vi.fn() } } };
  ({ menuEntriesFor } = await import("../module/scripts/ui/pointer-menu.mjs"));
  ({ handlessTokenEntries } = await import("../module/scripts/ui/menu-entries-token.mjs"));
  const { registerBasics } = await import("../module/scripts/runtime/turn/basics.mjs");
  registerBasics();
});
afterAll(() => { for ( const [k, v] of Object.entries(kept) ) { if ( v === undefined ) delete globalThis[k]; else globalThis[k] = v; } });
beforeEach(() => {
  seen.length = 0;
  game.user.isGM = true;
  canvas.tokens.controlled = [];
  // The engine's own listener, then a neighbour's.
  listeners.set(HOOK, [...(routes.get(HOOK) ?? []), (entries, context) => {
    seen.push(context);
    entries.push({ icon: "fa-solid fa-flask", label: "Neighbour", run() {} });
  }]);
});

describe("issue #470: a token's entries with no token in hand", () => {
  it("the engine's own listener of the hook is in the test", () => expect(routes.get(HOOK)?.length).toBe(1));
  it("the GM gets Observe, Token HUD and the neighbour's entry; the hook receives `token: null`, `aggressive: false`", () => {
    const labels = menuEntriesFor(target).map(e => e.label);
    expect(labels[0]).toBe("DND5ECOMBAT.Menu.Observer");
    expect(labels).toContain("Neighbour");
    expect(seen).toEqual([{ token: null, target, aggressive: false }]);
  });
  it("each entry says its category, one the neighbour did not give has none (MNU-83)", () => {
    const entries = menuEntriesFor(target);
    expect(entries[0].group).toBe("view");
    expect(entries.find(e => e.label === "Neighbour")).not.toHaveProperty("group");
    // MNU-84: Token HUD then the bug report, after every other entry, the neighbour's included.
    expect(entries.slice(-3).map(e => e.label)).toEqual(["Neighbour", "DND5ECOMBAT.Menu.Hud", "DND5ECOMBAT.Debogueur.Menu"]);
    expect(entries.slice(-2).map(e => e.group)).toEqual(["report", "report"]);
    const named = entries.map(e => e.group).filter(Boolean);
    expect(named.filter((g, i) => g !== named[i - 1])).toEqual([...new Set(named)]);   // each category in one piece
  });
  it("« Token HUD », « Request a roll » and « Bug report… » each leave with their own setting; Observe and the neighbour's stay (MNU-110, MNU-111)", async () => {
    const { registerActorMenu } = await import("../module/scripts/ui/actor-menu.mjs");
    registerActorMenu();
    const off = new Set();
    const get = game.settings.get;
    game.settings.get = (namespace, key) => !off.has(key);
    target.actor.system.abilities = {};
    const has = key => menuEntriesFor(target).some(e => e.label === `DND5ECOMBAT.${key}`);
    const entries = { tokenHudMenu: "Menu.Hud", groupRollMenu: "JetGroupe.Menu", debugMenu: "Debogueur.Menu" };
    try {
      for ( const [setting, label] of Object.entries(entries) ) {
        off.clear();
        expect(has(label)).toBe(true);
        off.add(setting);
        expect(Object.values(entries).filter(has)).toEqual(Object.values(entries).filter(l => l !== label));
        expect(has("Menu.Observer")).toBe(true);
        expect(menuEntriesFor(target).some(e => e.label === "Neighbour")).toBe(true);
      }
    }
    finally { game.settings.get = get; delete target.actor.system.abilities; }
  });
  it("nothing that needs an acting creature", () => {
    const labels = menuEntriesFor(target).map(e => e.label);
    for ( const key of ["Attaquer", "MainsNues", "MainsNuesChoix", "Soutien", "Relacher", "Suivre", "SuisMoi", "PremiersSoins", "FaireBoire", "MajOffensives"] ) {
      expect(labels).not.toContain(`DND5ECOMBAT.Menu.${key}`);
    }
  });
  describe("an object the engine does not pilot (MNU-03)", () => {
    const { actor } = target;
    const objects = { trap: { type: "npc", system: { attributes: {}, abilities: {}, details: { type: { value: "custom", custom: "Trap" } } } },
      group: { type: "group", system: {} } };
    const OWN = ["Neighbour", "DND5ECOMBAT.Menu.Hud", "DND5ECOMBAT.Debogueur.Menu"];
    afterEach(() => { target.actor = actor; });
    for ( const [name, data] of Object.entries(objects) ) it(`a ${name}: the neighbour's entries, Token HUD and the bug report, nothing else — nobody in hand, another in hand, itself in hand`, async () => {
      target.actor = { ...actor, ...data };
      expect(menuEntriesFor(target).map(e => e.label)).toEqual(OWN);
      expect(seen).toEqual([{ token: null, target, aggressive: false }]);
      const { tokenEntries } = await import("../module/scripts/ui/menu-entries-token.mjs");
      const { selfEntries } = await import("../module/scripts/ui/menu-entries-self.mjs");
      const labels = entries => entries.map(e => e.label);
      const hero = { ...target, id: "hero", actor };
      for ( const aggressive of [true, false] ) expect(labels(tokenEntries(hero, target, { aggressive })).sort()).toEqual(OWN.slice(1).sort());
      expect(labels(selfEntries(target)).sort()).toEqual([...OWN].sort());
      // A player who does not own it: nothing of the engine's.
      game.user.isGM = false;
      target.isOwner = false;
      try { expect(tokenEntries(hero, target)).toEqual([]); }
      finally { target.isOwner = true; }
    });
    it("marked attackable, a token in hand: the attacks first, then its own entries; opposite: not offensive, no mark, nobody in hand (MNU-162)", async () => {
      const { tokenEntries } = await import("../module/scripts/ui/menu-entries-token.mjs");
      const { attackEntries } = await import("../module/scripts/ui/menu-entries-attack.mjs");
      target.actor = { ...actor, ...objects.trap };
      target.flags = { "dnd5e-combat": { attackable: true } };
      const hero = { ...target, id: "hero", actor, flags: {} };
      const blade = { type: "attack", name: "", item: { name: "Blade", system: { attackModes: [] } }, attack: { type: { value: "melee" } } };
      armed.weapons = [{ activity: blade, melee: true }];
      try {
        const own = attackEntries(hero, target);
        expect(own.map(e => [e.label, e.group])).toEqual([["DND5ECOMBAT.Menu.Attaquer", "attack"]]);
        const keys = o => tokenEntries(hero, target, o).map(e => e.label);
        expect(keys({ aggressive: true })).toEqual(["DND5ECOMBAT.Menu.Attaquer", ...keys({ aggressive: false })]);
        expect(keys({ aggressive: false }).sort()).toEqual(OWN.slice(1).sort());
        expect(menuEntriesFor(target).map(e => e.label)).toEqual(OWN);
        target.flags = {};
        expect(keys({ aggressive: true }).sort()).toEqual(OWN.slice(1).sort());
      }
      finally { target.flags = {}; armed.weapons = null; }
    });
    it("no quick-conditions drawer, cover included; opposite: a creature has one", async () => {
      const { quickConditionsFor } = await import("../module/scripts/ui/quick-conditions.mjs");
      game.i18n.lang = "en";
      CONFIG.statusEffects = [];
      expect(quickConditionsFor(target)).not.toBeNull();
      target.actor = { ...actor, ...objects.trap };
      expect(quickConditionsFor(target)).toBeNull();
    });
  });
  it("Observe opens the sheet; Token HUD selects the token, then opens Foundry's HUD on it", () => {
    const [observe, hud] = handlessTokenEntries(target);
    observe.run();
    expect(sheetOpened).toBe(1);
    hud.run();
    expect(target.object.control).toHaveBeenCalledWith({ releaseOthers: true, switchView: false });
    expect(canvas.hud.token.bind).toHaveBeenCalledWith(target.object);
    // Selected first: the HUD's Hide, Lock, sort and level buttons act on the selected tokens.
    expect(target.object.control.mock.invocationCallOrder[0]).toBeLessThan(canvas.hud.token.bind.mock.invocationCallOrder[0]);
  });
  it("several tokens selected: nothing, as before, and the hook is not fired", () => {
    canvas.tokens.controlled = [target, target].map(document => ({ document }));
    expect(menuEntriesFor(target)).toEqual([]);
    expect(seen).toEqual([]);
  });
  it("a player gets nothing and the hook is not fired", () => {
    game.user.isGM = false;
    expect(menuEntriesFor(target)).toEqual([]);
    expect(seen).toEqual([]);
  });
  it("nothing for a token of another scene, or no token", () => {
    expect(menuEntriesFor({ ...target, parent: { id: "other" } })).toEqual([]);
    expect(menuEntriesFor(null)).toEqual([]);
  });
});
