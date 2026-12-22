/** MOV-178 to MOV-181: a creature that ends its turn in another creature's space falls Prone (runtime/movement/shared-space.mjs). */
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { heightsCross, proneFrom, summonHasBody } from "../module/scripts/core/movement/shared-space.mjs";
import { SUMMONS } from "../module/scripts/content/summons.mjs";
import { atLeast, featureLevel } from "../module/scripts/core/engine/levels.mjs";

const routes = [];
vi.mock("../module/scripts/runtime/router.mjs", async original => ({ ...await original(),
  route: (hook, handler, options) => routes.push([hook, handler, options]) }));
// Who is inside whom is adapter/monsters/swallow.mjs's own business: here a token says so with a flag.
vi.mock("../module/scripts/adapter/monsters/swallow.mjs", async original => ({ ...await original(),
  swallowerOf: token => (token.getFlag("dnd5e-combat", "insideTest") ? { token: {} } : null) }));

const SIZES = { tiny: 0, sm: 1, med: 2, lg: 3, huge: 4 };
const said = [];
let scene, on;
/** What a spell placed: the summoning item, by its identifier, as dnd5e notes it on the summoned actor. */
const SPELL = "Actor.Caster.Item.";

/** A creature's token on the square (0, 0) unless told otherwise, put on the scene. */
function creature(name, { size="med", x=0, y=0, elevation=0, level="L1", width=1, statuses=[], immune=[], hidden=false, disposition=1, flags={},
  effects=[], items=[], type="npc", isCreature=true, swarm="", summonedBy=null }={}) {
  const actor = { documentName: "Actor", name, uuid: `Actor.${name}`, type, statuses: new Set(statuses), items, effects, flags: {},
    system: { isCreature, details: { type: { swarm } }, traits: { size, ci: { value: new Set(immune) } } } };
  actor.getFlag = (scope, key) => ((summonedBy && (key === "summon.origin")) ? `${SPELL}${summonedBy}` : undefined);
  actor.toggleStatusEffect = vi.fn(async id => { actor.statuses.add(id); });
  const token = { id: name, uuid: `Token.${name}`, name, actor, hidden, disposition, displayName: 50, parent: scene, flags: { "dnd5e-combat": flags },
    getFlag: (scope, key) => (scope === "dnd5e-combat" ? flags[key] : undefined), _source: { x, y, elevation, level, width, height: width },
    getSize: data => ({ width: data.width * 100, height: data.height * 100 }) };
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
  globalThis.game = { settings: { get: (scope, key) => ((key === "sharedSpaceProne") ? on : undefined), register() {} }, user: { isGM: true }, modules: { get: () => null },
    users: [{ id: "gm", isGM: true }, { id: "player", isGM: false }],
    i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}`, lang: "en" } };
  globalThis.foundry = { utils: { throttle: fn => fn, debounce: fn => fn, isNewerVersion: () => false, escapeHTML: s => s } };
  globalThis.fromUuidSync = uuid => (uuid?.startsWith(SPELL) ? { type: "spell", name: "", flags: {}, getFlag: () => undefined, system: { identifier: uuid.slice(SPELL.length) } } : null) ?? scene?.tokens.find(t => t.actor.uuid === uuid)?.actor ?? null;
  globalThis.CONFIG = { DND5E: { actorSizes: Object.fromEntries(Object.entries(SIZES).map(([k, numerical]) => [k, { numerical }])) },
    specialStatusEffects: { DEFEATED: "dead" }, queries: {}, Token: { movement: { actions: {} } } };
  globalThis.canvas = { tokens: {} };
  globalThis.ChatMessage = { implementation: { getSpeaker: s => s, create: data => { said.push(data); return data; } } };
  const { registerSharedSpace } = await import("../module/scripts/runtime/movement/shared-space.mjs");
  registerSharedSpace();
}, 60000);

beforeEach(() => {
  said.length = 0;
  on = true;
  const grid = { sizeX: 100, sizeY: 100, distance: 5, isGridless: false, isHexagonal: false, getOffset: p => ({ i: Math.floor(p.y / 100), j: Math.floor(p.x / 100) }) };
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

describe("what a spell places", () => {
  it("has no body: a piloted object, a zone, an image, a sensor, a light, the force of an Unseen Servant", () => {
    for ( const id of ["spiritual-weapon", "flaming-sphere", "mordenkainens-sword", "conjure-fey", "bigbys-hand", "conjure-elemental", "guardian-of-faith",
      "mordenkainens-faithful-hound", "silent-image", "clairvoyance", "light", "unseen-servant"] ) expect([id, summonHasBody(SUMMONS[id])]).toEqual([id, false]);
  });

  it("opposite: a summoned creature has one, a steed that stays out of combat too, and so has what no rule describes", () => {
    for ( const id of ["summon-beast", "find-familiar", "find-steed", "animate-dead", "phantom-steed"] ) expect([id, summonHasBody(SUMMONS[id])]).toEqual([id, true]);
    expect(summonHasBody(null)).toBe(true);
  });
});

describe("the height", () => {
  it("feet on a head are not in the same space; one foot lower they are", () => {
    expect(heightsCross({ bottom: 5, top: 10 }, { bottom: 0, top: 5 })).toBe(false);
    expect(heightsCross({ bottom: 4, top: 9 }, { bottom: 0, top: 5 })).toBe(true);
    expect(heightsCross({ bottom: 0, top: 5 }, { bottom: 5, top: 10 })).toBe(false);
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
    ["just under a flier at 5 ft", { elevation: 5 }],
    ["with a creature the GM hid (out of play)", { hidden: true }],
    ["with a real Spiritual Weapon", { summonedBy: "spiritual-weapon" }],
    ["with a conjured elemental's zone", { summonedBy: "conjure-elemental" }],
    ["on another level", { level: "L2" }],
    ["with a corpse", { statuses: ["dead"] }],
    ["with an object of the scene", { flags: { object: true } }],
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

  it("a flier just above: 5 ft over a Medium creature, 10 ft over a Large one, nothing; lower than its head, Prone", async () => {
    creature("Goblin", { size: "med" });
    creature("Ogre", { size: "lg", x: 500, width: 2 });
    expect(await endTurn(creature("Over the goblin", { elevation: 5 }))).toBe(false);
    expect(await endTurn(creature("Over the ogre", { x: 600, elevation: 10 }))).toBe(false);
    expect(await endTurn(creature("In the ogre", { x: 600, elevation: 5 }))).toBe(true);
  });

  describe("the last scroll of a spell, gone with its reading", () => {
    /** The marks dnd5e would write on the token this spell summons; the item, deleted since, is no longer found. */
    const summoned = identifier => {
      const config = { tokenUpdates: {}, actorUpdates: {}, placement: {} };
      for ( const [hook, handler] of routes ) if ( hook === "dnd5e.preSummonToken" ) handler({ item: fromUuidSync(SPELL + identifier) }, {}, config, {});
      return config.tokenUpdates;
    };

    it("a Flaming Sphere is marked as it is placed, and nobody falls in it", async () => {
      expect(summoned("flaming-sphere")).toEqual({ "flags.dnd5e-combat.noBody": true });
      creature("Sphere", { flags: { noBody: true } });
      expect(await endTurn(creature("Hero"))).toBe(false);
    });

    it("opposite: a summoned beast, or a summons no rule describes, is not marked", () => {
      expect(summoned("summon-beast")).toEqual({});
      expect(summoned("some-homebrew")).toEqual({});
    });
  });

  it("a summoned creature counts", async () => {
    creature("Wolf", { summonedBy: "summon-beast" });
    expect(await endTurn(creature("Hero"))).toBe(true);
  });

  it("on hexagons, the spaces the core gives the tokens decide", async () => {
    scene.grid.isHexagonal = true;
    const big = creature("Ogre", { size: "lg", width: 2 }), beside = creature("Beside", { x: 100, y: 100 }), inside = creature("Inside", { x: 100 });
    big.getOccupiedGridSpaceOffsets = () => [{ i: 0, j: 0 }, { i: 0, j: 1 }, { i: 1, j: 0 }];
    beside.getOccupiedGridSpaceOffsets = () => [{ i: 1, j: 1 }];
    inside.getOccupiedGridSpaceOffsets = () => [{ i: 0, j: 1 }];
    expect(await endTurn(beside)).toBe(false);
    expect(await endTurn(inside)).toBe(true);
  });

  it("on hexagons, the core sweeps the walls only for the tokens close by, and once for the one whose turn ends", async () => {
    scene.grid.isHexagonal = true;
    const cells = j => vi.fn(() => [{ i: 0, j }]);
    const hero = Object.assign(creature("Hero"), { getOccupiedGridSpaceOffsets: cells(0) });
    const near = [1, 1, 1].map((j, n) => Object.assign(creature(`Near ${n}`, { x: 100 }), { getOccupiedGridSpaceOffsets: cells(j) }));
    const corpse = Object.assign(creature("Corpse", { statuses: ["dead"] }), { getOccupiedGridSpaceOffsets: cells(0) });
    const far = [5, 9].map(j => Object.assign(creature(`Far ${j}`, { x: j * 100 }), { getOccupiedGridSpaceOffsets: cells(j) }));
    expect(await endTurn(hero)).toBe(false);
    expect(hero.getOccupiedGridSpaceOffsets).toHaveBeenCalledTimes(1);
    for ( const t of near ) expect(t.getOccupiedGridSpaceOffsets).toHaveBeenCalledTimes(1);
    for ( const t of [corpse, ...far] ) expect(t.getOccupiedGridSpaceOffsets).not.toHaveBeenCalled();
  });

  it("opposite: the setting off, nothing", async () => {
    const hero = creature("Hero");
    creature("Friend");
    on = false;
    expect(await endTurn(hero)).toBe(false);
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
  it.each([["Invisible", { statuses: ["invisible"] }], ["of a Secret disposition", { disposition: -2 }]])(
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

  it("a hidden creature that falls: the line goes to the GM alone, with its real name", async () => {
    const lurker = creature("Lurker", { hidden: true });
    lurker.displayName = 0;
    creature("Friend");
    await endTurn(lurker);
    expect(said).toHaveLength(1);
    expect(said[0].whisper).toEqual(["gm"]);
    expect(said[0].content).toContain("Lurker");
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
