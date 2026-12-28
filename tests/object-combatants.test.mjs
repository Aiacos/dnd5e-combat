import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MODULE_ID } from "../module/scripts/constants.mjs";

/** TRN-161 (owner, 2026-12-27): an object is never offered nor added as a combatant; one the engine pilots (Spiritual Weapon) is. */
const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler, options) => routes.set(hook, { handler, options }) }));
vi.mock("../module/scripts/runtime/rolls/group-roll.mjs", () => ({ requestGroupRoll: vi.fn(async () => null) }));
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({ canSee: () => true, canLocate: () => true }));
vi.mock("../module/scripts/adapter/vision/hide.mjs", () => ({ hiddenEffectsOf: () => [] }));
vi.mock("../module/scripts/adapter/support/token-art.mjs", () => ({ tokenArt: () => "" }));

const { registerObjectCombatants } = await import("../module/scripts/runtime/turn/object-combatants.mjs");
const { allowObject } = await import("../module/scripts/adapter/turn/object-combatants.mjs");
const { joinSummonerCombat } = await import("../module/scripts/adapter/summons/summons.mjs");
const { registerObjectHud } = await import("../module/scripts/ui/object-hud.mjs");
const { toggleCombat } = await import("../module/scripts/runtime/table/hud-actions.mjs");
const { launchCandidates, launchCombat } = await import("../module/scripts/runtime/turn/combat-launch.mjs");

const actor = (type="npc", creature=null) => ({ id: type, type, items: [], statuses: new Set(), hasPlayerOwner: false,
  system: { attributes: { hp: { value: 5, max: 5 } }, details: { type: creature ?? { value: "humanoid" } } } });
const TRAP = { value: "custom", custom: "Trap" };
const token = (name, a, more={}) => ({ id: name, uuid: name, name, actor: a, actorId: a?.id, flags: {}, inCombat: false, ...more });
const goblin = () => token("Goblin", actor());
/** Spiritual Weapon on the scene: the object flag, and the caster's spell it comes from (`fromUuidSync`). */
const piloted = (more={}) => {
  const a = { ...actor(), getFlag: (_scope, key) => (key === "summon.origin" ? "spell" : null) };
  globalThis.fromUuidSync = uuid => (uuid === "spell" ? SPELL : null);
  return token("Spiritual Weapon", a, { flags: { [MODULE_ID]: { object: true } }, getFlag: () => null, ...more });
};
const SPELL = { actor: { id: "caster" }, name: "Spiritual Weapon", type: "spell", flags: {}, system: { identifier: "spiritual-weapon" }, getFlag: () => null };
const objects = () => ({
  "a « Trap » creature type": token("Spikes", actor("npc", TRAP)),
  "a trap marked attackable (TRN-162)": token("Spikes", actor("npc", TRAP), { flags: { [MODULE_ID]: { attackable: true } } }),
  "the object flag": token("Weapon", actor(), { flags: { [MODULE_ID]: { object: true } } }),
  "a group": token("Chest", actor("group")),
  "an encounter": token("Ambush", actor("encounter"))
});

let warned;
beforeEach(() => {
  vi.useFakeTimers();
  routes.clear();
  warned = [];
  globalThis.ui = { notifications: { warn: text => warned.push(text) } };
  globalThis.game = { user: { isGM: true }, users: [], settings: { get: () => null }, combats: { contents: [], viewed: null },
    i18n: { format: (key, data) => `${key} ${data.names ?? ""}`, localize: key => key } };
});
afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); for ( const k of ["ui", "game", "canvas", "TokenDocument", "fromUuidSync"] ) delete globalThis[k]; });

const REFUSAL = "DND5ECOMBAT.Lancement.PasUneCreature";

describe("TRN-161: the veto on the creation of a combatant", () => {
  const create = (combatant, options={}) => routes.get("preCreateCombatant").handler(combatant, {}, options);
  beforeEach(() => registerObjectCombatants());

  it("each kind of object is refused, a creature is not", () => {
    expect(routes.get("preCreateCombatant").options.cancellable).toBe(true);
    for ( const [kind, t] of Object.entries(objects()) ) expect(create({ token: t, actor: t.actor }), kind).toBe(false);
    const g = goblin();
    expect(create({ token: g, actor: g.actor })).toBe(true);
  });

  it("a piloted object goes through without the option; a trap by its type never does, whoever summoned it", () => {
    expect(create({ token: piloted() })).toBe(true);
    const trap = piloted();
    trap.actor.system.details.type = TRAP;
    expect(create({ token: trap })).toBe(false);
  });

  it("an object without a token on the scene is judged on its actor", () => {
    expect(create({ token: null, actor: actor("npc", TRAP) })).toBe(false);
    expect(create({ token: null, actor: actor() })).toBe(true);
  });

  it("an initiative event (no token, no actor) goes through", () => {
    expect(create({ token: null, actor: null })).toBe(true);
    expect(create({ token: undefined, actor: undefined })).toBe(true);
  });

  it("the explicit option lets an object in, and only when true", () => {
    const t = objects()["a « Trap » creature type"];
    expect(create({ token: t }, { [MODULE_ID]: { objectCombatant: true } })).toBe(true);
    expect(create({ token: t }, allowObject())).toBe(true);
    expect(create({ token: t }, { [MODULE_ID]: { objectCombatant: "yes" } })).toBe(false);
    expect(create({ token: t }, { [MODULE_ID]: {} })).toBe(false);
  });

  it("allowObject keeps the other options", () => {
    expect(allowObject({ render: false, [MODULE_ID]: { a: 1 } })).toEqual({ render: false, [MODULE_ID]: { a: 1, objectCombatant: true } });
  });

  it("the reason is told once for the objects refused together", () => {
    for ( const t of [objects()["a « Trap » creature type"], objects()["a group"]] ) create({ token: t });
    expect(warned).toEqual([]);
    vi.runAllTimers();
    expect(warned).toEqual([`${REFUSAL} Spikes, Chest`]);
  });
});

describe("TRN-161: in Theatre of the mind, where the engine's other listeners rest", () => {
  it("the veto and the Token HUD's button still answer", async () => {
    const { createRouter } = await vi.importActual("../module/scripts/runtime/router.mjs");
    registerObjectCombatants();
    registerObjectHud();
    const hooks = {};
    const router = createRouter({ subscribe: (hook, fn) => { hooks[hook] = fn; }, isExecutor: () => true, report: (_entry, err) => { throw err; }, paused: () => true });
    for ( const [hook, { handler, options }] of routes ) router.on(hook, handler, options);
    const trap = objects()["a « Trap » creature type"], g = goblin();
    expect(hooks.preCreateCombatant({ token: trap }, {}, {})).toBe(false);
    expect(hooks.preCreateCombatant({ token: g }, {}, {})).toBe(true);
    const button = { addEventListener: vi.fn() };
    hooks.renderTokenHUD({ document: trap }, { querySelector: () => button });
    expect(button.addEventListener).toHaveBeenCalledWith("click", expect.any(Function));
  });
});

describe("TRN-161: a piloted object keeps its place after its caster (§16.15)", () => {
  it("joinSummonerCombat adds it right after the caster, and the veto lets it in", async () => {
    registerObjectCombatants();
    const summoned = piloted({ parent: { id: "S" }, hidden: false });
    const combat = { started: true, scene: summoned.parent, combatants: [{ actor: SPELL.actor, initiative: 12, tokenId: "c" }],
      createEmbeddedDocuments: async (_type, data, options) =>
        data.filter(() => routes.get("preCreateCombatant").handler({ token: summoned, actor: summoned.actor }, {}, options) !== false) };
    globalThis.game.combats = [combat];
    const made = await joinSummonerCombat(summoned);
    expect(made?.tokenId).toBe("Spiritual Weapon");
    expect(made.initiative).toBeLessThan(12);
  });
});

describe("TRN-161: the combat controls of the Token HUD", () => {
  it("the menu's control: an object is not added and the reason is told, a creature is; an object already there can leave", async () => {
    const made = [], removed = [];
    globalThis.TokenDocument = { implementation: { createCombatants: async t => { made.push(...t); }, deleteCombatants: async t => { removed.push(...t); } } };
    const trap = objects()["a « Trap » creature type"], g = goblin();
    await toggleCombat(trap);
    await toggleCombat(g);
    vi.runAllTimers();
    expect(made).toEqual([g]);
    expect(warned).toEqual([`${REFUSAL} Spikes`]);
    const weapon = piloted();
    await toggleCombat(weapon);
    expect(made).toEqual([g, weapon]);
    trap.inCombat = true;
    await toggleCombat(trap);
    expect(removed).toEqual([trap]);
  });

  /** A click on the HUD's button of `doc`, `selected` being controlled. True: the click reaches the core. */
  function click(doc, selected=[doc]) {
    let listener;
    globalThis.canvas = { tokens: { controlled: selected.map(document => ({ document })) } };
    registerObjectHud();
    routes.get("renderTokenHUD").handler({ document: doc, object: { controlled: selected.includes(doc) } },
      { querySelector: () => ({ addEventListener: (_type, fn) => { listener = fn; } }) });
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    listener(event);
    vi.runAllTimers();
    return !event.stopPropagation.mock.calls.length;
  }

  it("Foundry's HUD: a click on objects only is stopped, with the reason", () => {
    const trap = objects()["a « Trap » creature type"];
    expect(click(trap)).toBe(false);
    expect(click(trap, [])).toBe(false);
    expect(warned).toEqual([`${REFUSAL} Spikes`, `${REFUSAL} Spikes`]);
  });

  it("opposites: a creature, a creature selected with the object, an object to take out", () => {
    const trap = objects()["a « Trap » creature type"];
    expect(click(goblin())).toBe(true);
    expect(click(trap, [trap, goblin()])).toBe(true);
    expect(click({ ...trap, inCombat: true })).toBe(true);
    expect(click(piloted())).toBe(true);
    expect(warned).toEqual([]);
  });
});

describe("TRN-161: the combat launch", () => {
  const scene = list => {
    const s = { id: "S", tokens: list };
    for ( const t of list ) Object.assign(t, { parent: s, getFlag: () => null });
    for ( const t of list ) t.actor.getFlag = () => null;
    globalThis.canvas = { scene: s, level: null };
    return s;
  };

  it("no list holds an object, spotted by the players or not", () => {
    const hero = token("Hero", { ...actor("character"), hasPlayerOwner: true, testUserPermission: () => true });
    globalThis.game.users = [{ isGM: false, active: true }];
    const lists = launchCandidates(scene([hero, goblin(), ...Object.values(objects())]));
    expect(lists.players.map(e => e.name)).toEqual(["Hero"]);
    expect(lists.seen.map(e => e.name)).toEqual(["Goblin"]);
    expect(lists.rest).toEqual([]);
  });

  it("a piloted object cast before the combat is listed, to act after its master", () => {
    const weapon = piloted();
    const s = scene([goblin()]);
    s.tokens.push(Object.assign(weapon, { parent: s }));
    const lists = launchCandidates(s);
    expect([...lists.players, ...lists.seen, ...lists.rest].map(e => [e.name, e.summon])).toEqual([["Goblin", null], ["Spiritual Weapon", "after"]]);
  });

  it("the public launch given an object only starts nothing", async () => {
    const trap = objects()["a « Trap » creature type"];
    scene([trap]);
    globalThis.fromUuidSync = () => trap;
    expect(await launchCombat({ participants: [{ uuid: "Spikes" }] })).toBeNull();
    expect(warned).toEqual(["DND5ECOMBAT.Lancement.Personne"]);
  });
});

describe("TRN-161: « nearby creature » scans leave objects out", () => {
  // Private functions deep in their resolutions: held on their source, as the other guards of the suite.
  const SCANS = {
    "runtime/characters/after-sneak.mjs": /candidates = first\.parent\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/characters/maneuver-dice.mjs": /candidates = first\.parent\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/characters/mark-splash.mjs": /const alive = [^;]*!isObjectToken\(t\)/,
    "runtime/characters/vitality.mjs": /scene\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/spells/control.mjs": /near = token\.parent\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/movement/teleport.mjs": /scene\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/movement/teleport-options.mjs": /scene\.tokens\.filter\([^;]*!isObjectToken\(t\)/,
    "runtime/effects/endings.mjs": /around = bearer\.parent\.tokens\.filter\([^;]*!isObjectToken\(t\)/
  };
  for ( const [file, scan] of Object.entries(SCANS) ) {
    it(file, () => expect(readFileSync(new URL(`../module/scripts/${file}`, import.meta.url), "utf8")).toMatch(scan));
  }
});
