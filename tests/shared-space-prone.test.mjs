/** MOV-178 to MOV-181: a creature that ends its turn in another creature's space falls Prone (runtime/movement/shared-space.mjs). */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { proneFrom } from "../module/scripts/core/movement/shared-space.mjs";
import { atLeast, featureLevel } from "../module/scripts/core/engine/levels.mjs";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(),
  route: (hook, handler, options) => routes.push([hook, handler, options]) }));
// Who is inside whom is adapter/monsters/swallow.mjs's own business: here a token says so with a flag.
vi.mock("../module/scripts/adapter/monsters/swallow.mjs", async original => ({ ...await original(),
  swallowerOf: token => (token.getFlag("dnd5e-combat", "insideTest") ? { token: {} } : null) }));

const SIZES = { tiny: 0, sm: 1, med: 2, lg: 3, huge: 4 };
const said = [];
let scene;

/** A creature's token on the square (0, 0) unless told otherwise, put on the scene. */
function creature(name, { size="med", x=0, y=0, elevation=0, level="L1", width=1, statuses=[], immune=[], hidden=false, disposition=1, flags={},
  effects=[], items=[], type="npc", isCreature=true, swarm="" }={}) {
  const actor = { documentName: "Actor", name, uuid: `Actor.${name}`, type, statuses: new Set(statuses), items, effects, flags: {},
    system: { isCreature, details: { type: { swarm } }, traits: { size, ci: { value: new Set(immune) } } } };
  actor.toggleStatusEffect = vi.fn(async id => { actor.statuses.add(id); });
  const token = { id: name, uuid: `Token.${name}`, name, actor, hidden, disposition, displayName: 50, parent: scene, flags: { "dnd5e-combat": flags },
    getFlag: (scope, key) => (scope === "dnd5e-combat" ? flags[key] : undefined), _source: { x, y, elevation, level, width, height: width } };
  scene.tokens.push(token);
  return token;
}
/** The turn of `token` ends, the next one starts. */
async function endTurn(token, { started=true, prior={ round: 1, turn: 0 }, current={ round: 1, turn: 1 } }={}) {
  const combat = { started, combatants: new Map([["c1", { token, actor: token.actor }]]) };
  for ( const [hook, handler] of routes ) if ( hook === "combatTurnChange" ) await handler(combat, { ...prior, combatantId: "c1" }, { ...current, combatantId: "c2" });
  return token.actor.statuses.has("prone");
}

beforeAll(async () => {
  globalThis.Hooks ??= { on() {}, once() {}, callAll() {}, call: () => true };
  globalThis.CONST = { ...globalThis.CONST, TOKEN_DISPOSITIONS: { SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 },
    TOKEN_DISPLAY_MODES: { NONE: 0, CONTROL: 10, OWNER_HOVER: 20, HOVER: 30, OWNER: 40, ALWAYS: 50 } };
  globalThis.game = { settings: { get: () => undefined, register() {} }, user: { isGM: true }, modules: { get: () => null },
    users: [{ id: "gm", isGM: true }, { id: "player", isGM: false }],
    i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}`, lang: "en" } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false, escapeHTML: s => s } };
  globalThis.fromUuidSync = uuid => scene?.tokens.find(t => t.actor.uuid === uuid)?.actor ?? null;
  globalThis.CONFIG = { DND5E: { actorSizes: Object.fromEntries(Object.entries(SIZES).map(([k, numerical]) => [k, { numerical }])) },
    specialStatusEffects: { DEFEATED: "dead" }, queries: {}, Token: { movement: { actions: {} } } };
  globalThis.canvas = { tokens: {} };
  globalThis.ChatMessage = { implementation: { getSpeaker: s => s, create: data => { said.push(data); return data; } } };
  const { registerSharedSpace } = await import("../module/scripts/runtime/movement/shared-space.mjs");
  registerSharedSpace();
}, 60000);

beforeEach(() => {
  said.length = 0;
  const grid = { sizeX: 100, sizeY: 100, distance: 5, isGridless: false, getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }) };
  scene = { grid, tokens: [] };
});

describe("the rule (SRD 5.2, Moving Around Other Creatures)", () => {
  it("falls because of a creature of its size or larger; not when larger; never when Tiny", () => {
    expect(proneFrom(SIZES.med, [{ size: SIZES.med }])).toHaveLength(1);
    expect(proneFrom(SIZES.med, [{ size: SIZES.lg }])).toHaveLength(1);
    expect(proneFrom(SIZES.lg, [{ size: SIZES.med }])).toHaveLength(0);
    expect(proneFrom(SIZES.tiny, [{ size: SIZES.huge }])).toHaveLength(0);
  });

  it("with several creatures there, one it is not larger than is enough", () => {
    expect(proneFrom(SIZES.lg, [{ size: SIZES.med }, { size: SIZES.lg }])).toEqual([{ size: SIZES.lg }]);
  });
});

describe("at the end of a turn", () => {
  it("in an ally's space: Prone, where it stands, one public line; the other one keeps standing", async () => {
    const hero = creature("Hero"), friend = creature("Friend");
    expect(await endTurn(hero)).toBe(true);
    expect(friend.actor.statuses.has("prone")).toBe(false);
    expect(hero._source).toMatchObject({ x: 0, y: 0 });
    expect(said).toHaveLength(1);
    expect(said[0].content).toContain("EspacePartage.ATerre ");
    expect(said[0].whisper).toBeUndefined();
  });

  it("an unconscious occupant counts", async () => {
    const hero = creature("Hero");
    creature("Fallen", { statuses: ["unconscious", "incapacitated", "prone"] });
    expect(await endTurn(hero)).toBe(true);
  });

  it("one square of a big creature's space is enough", async () => {
    const hero = creature("Hero", { x: 200, y: 200 });
    creature("Ogre", { size: "huge", width: 3 });
    expect(await endTurn(hero)).toBe(true);
  });

  it.each([
    ["alone on its square", { x: 100 }],
    ["above it", { elevation: 10 }],
    ["on another level", { level: "L2" }],
    ["with a corpse", { statuses: ["dead"] }],
    ["with a piloted object", { flags: { object: true } }],
    ["with a container's token (a group)", { type: "group", isCreature: false }],
    ["with a vehicle", { type: "vehicle", isCreature: false }],
    ["with a creature inside it (swallowed, engulfed)", { flags: { insideTest: true } }],
    ["with a swarm", { swarm: "tiny" }],
    ["with its mount", { id: "mount" }],
    ["with a smaller creature", { size: "sm" }]
  ])("opposite: %s, nothing", async (label, options) => {
    const hero = creature("Hero", { flags: (options.id === "mount") ? { mountedOn: "Other" } : {} });
    creature("Other", options);
    scene.tokens.get = id => scene.tokens.find(t => t.id === id) ?? null;
    expect(await endTurn(hero)).toBe(false);
    expect(said).toHaveLength(0);
  });

  it("opposite: the mount with its rider, nothing", async () => {
    const mount = creature("Horse");
    creature("Rider", { flags: { mountedOn: "Horse" } });
    scene.tokens.get = id => scene.tokens.find(t => t.id === id) ?? null;
    expect(await endTurn(mount)).toBe(false);
  });

  it("opposite: a grappler and its victim, whichever turn ends", async () => {
    const grapple = { disabled: false, statuses: new Set(["grappled"]), system: { origin: { activity: "Actor.Grappler.Item.x.Activity.y" } }, getFlag: () => undefined };
    const grappler = creature("Grappler"), victim = creature("Victim", { effects: [grapple] });
    expect(await endTurn(victim)).toBe(false);
    expect(await endTurn(grappler)).toBe(false);
  });

  it("opposite: Tiny, immune to Prone, or dead itself, nothing", async () => {
    creature("Friend");
    expect(await endTurn(creature("Rat", { size: "tiny" }))).toBe(false);
    expect(await endTurn(creature("Ooze", { immune: ["prone"] }))).toBe(false);
    expect(await endTurn(creature("Corpse", { statuses: ["dead"] }))).toBe(false);
    expect(await endTurn(creature("Swallowed", { flags: { insideTest: true } }))).toBe(false);
    expect(await endTurn(creature("Swarm", { swarm: "tiny" }))).toBe(false);
    expect(said).toHaveLength(0);
  });

  it("already Prone: nothing written, nothing said", async () => {
    const hero = creature("Hero", { statuses: ["prone"] });
    creature("Friend");
    await endTurn(hero);
    expect(hero.actor.toggleStatusEffect).not.toHaveBeenCalled();
    expect(said).toHaveLength(0);
  });

  it("opposite: a turn taken back, or a combat not started, ends no turn", async () => {
    const hero = creature("Hero");
    creature("Friend");
    expect(await endTurn(hero, { prior: { round: 1, turn: 1 }, current: { round: 1, turn: 0 } })).toBe(false);
    expect(await endTurn(hero, { started: false })).toBe(false);
  });
});

describe("what the table is told", () => {
  it.each([["hidden by the GM", { hidden: true }], ["Invisible", { statuses: ["invisible"] }], ["of a Secret disposition", { disposition: -2 }]])(
    "an occupant %s: Prone, the public line gives no reason, the GM gets it apart", async (label, options) => {
      const hero = creature("Hero");
      creature("Lurker", options);
      expect(await endTurn(hero)).toBe(true);
      expect(said).toHaveLength(2);
      expect(said[0].content).toContain("EspacePartage.ATerreSansRaison");
      expect(JSON.stringify(said[0])).not.toContain("Lurker");
      expect(said[1]).toMatchObject({ whisper: ["gm"] });
      expect(said[1].content).toContain("Lurker");
    });

  it("a hidden creature that falls: the line goes to the GM alone", async () => {
    const lurker = creature("Lurker", { hidden: true });
    creature("Friend");
    await endTurn(lurker);
    expect(said).toHaveLength(1);
    expect(said[0].whisper).toEqual(["gm"]);
  });

  it("a name the players may not read is not written in the public line", async () => {
    const foe = creature("Boss");
    foe.displayName = 0;
    creature("Friend");
    await endTurn(foe);
    expect(JSON.stringify(said[0])).not.toContain("Boss");
  });
});

describe("the automation level", () => {
  it("plays from Assisted up, by the active GM only; not on Essentials", () => {
    expect(atLeast("assisted", featureLevel("registerSharedSpace"))).toBe(true);
    expect(atLeast("essentials", featureLevel("registerSharedSpace"))).toBe(false);
    expect(routes.find(([hook]) => hook === "combatTurnChange")[2].executor).toBe(true);
  });
});
