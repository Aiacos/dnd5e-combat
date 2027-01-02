/**
 * Movement spec (prive/specs/MOVEMENT.md): what holds a move back, in runtime/movement/move-gate.mjs — the player's checks (movement of the
 * turn, occupied end, Gust of Wind's extra cost), the limits that hold the GM too (barrier, Ethereal Wall of Force, leash), and the
 * memory of a forced reason. Every Foundry-facing import is replaced by a stub that the test drives through `world`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const world = vi.hoisted(() => ({
  combatant: null, cap: 30, occupied: false, grappled: false, windward: 0, barrier: null, ethereal: false, forceWall: false,
  leashes: [], distance: null, answer: true, asked: 0, occupants: [{}], allyMode: "allowed", proneAloft: false, threats: [], offered: 0, split: null, alive: true, continued: null, seen: []
}));

vi.mock("../module/scripts/adapter/table/factions.mjs", () => ({ areAllies: (a, b) => b.ally === true }));
vi.mock("../module/scripts/adapter/areas/barriers.mjs", () => ({ barrierCrossed: () => world.barrier }));
vi.mock("../module/scripts/adapter/vision/plane.mjs", () => ({ isEthereal: () => world.ethereal, etherealWallBetween: () => world.forceWall }));
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  combatantFor: () => world.combatant, readBudget: () => ({}), writeBudget: async () => {}, positionOf: w => ({ x: w.x }),
  distanceBetween: (token, other, { posA }={}) => ({ value: world.distance ? world.distance((posA ?? token._source).x, other) : 0 })
}));
vi.mock("../module/scripts/adapter/summons/pilot.mjs", () => ({ pilotOf: () => null, summonerToken: () => null, groupTokens: () => [] }));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ lengthIn: n => n }));
vi.mock("../module/scripts/adapter/movement/movement.mjs", () => ({
  continuedFlags: () => world.continued, walkOptions: () => ({}), moveKeepingFlags: (token, waypoints, options) => token.move(waypoints, options)
}));
vi.mock("../module/scripts/adapter/effects/conditions.mjs", () => ({ fearSources: () => [], leashesOf: () => world.leashes }));
vi.mock("../module/scripts/adapter/movement/altitude.mjs", () => ({ proneAloft: () => world.proneAloft }));
vi.mock("../module/scripts/adapter/movement/windward.mjs", () => ({ windwardCost: () => world.windward }));
vi.mock("../module/scripts/runtime/engine/reactions.mjs", () => ({
  opportunityThreats: (token, waypoints, { offered }) => {
    const found = world.threats.filter(t => !offered.includes(t));
    world.seen.push([...offered]);
    offered.push(...found);
    return found;
  }, resolveOpportunity: async () => { world.offered++; return world.alive; }, splitForReady: () => world.split, movedByReaction: () => false,
  standsAt: (token, { x }) => token._source.x === x
}));
vi.mock("../module/scripts/runtime/items/scatter.mjs", () => ({ scatterStop: () => true }));
vi.mock("../module/scripts/runtime/engine/levels.mjs", () => ({ levelAtLeast: () => true }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: key => key, log: () => {} }));
vi.mock("../module/scripts/runtime/turn/turn.mjs", () => ({ askAnyway: async () => { world.asked++; return world.answer; } }));
vi.mock("../module/scripts/runtime/engine/actions.mjs", () => ({
  isGrappled: () => world.grappled, movementCap: () => world.cap, occupantsAt: () => (world.occupied ? world.occupants : []), pilotMove: () => ({})
}));

const { moveIssues, onPreMoveToken, acceptedBeforeWalk, moveOnceDecided } = await import("../module/scripts/runtime/movement/move-gate.mjs");

const reset = { combatant: null, cap: 30, occupied: false, grappled: false, windward: 0, barrier: null, ethereal: false, forceWall: false,
  leashes: [], distance: null, answer: true, asked: 0, occupants: [{}], allyMode: "allowed", proneAloft: false, threats: [], offered: 0, split: null, alive: true, continued: null, seen: [] };
beforeEach(() => {
  Object.assign(world, reset, { seen: [] });
  globalThis.game = { user: { isGM: false }, settings: { get: () => world.allyMode } };
  globalThis.CONFIG = { Token: { movement: { actions: { walk: {}, blink: { teleport: true }, displace: {} } } } };
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; vi.restoreAllMocks(); });

let n = 0;
/** A token at x = 0, and a walk of `cost` to x (one step), its last step's action `action`. */
const token = () => ({ name: "Hero", uuid: `Scene.s.Token.t${++n}`, _source: { x: 0 }, actor: { statuses: new Set() },
  parent: { grid: { units: "ft" } }, getCenterPoint: p => p, move: vi.fn(async () => true) });
const walk = (x, cost, action="walk") => ({
  passed: { waypoints: [{ x, action }], cost }, pending: { waypoints: [], cost: 0 }, history: { cost: 0 }, destination: { x, action }, origin: { x: 0 }
});
const keys = issues => issues.map(i => i.key);

describe("MOV-12 — no movement budget out of combat", () => {
  it("out of combat, a player's walk of 200 ft is not refused for distance", () => {
    expect(moveIssues(token(), walk(200, 200))).toEqual([]);
  });
  it("opposite: in combat, the same walk beyond the movement of the turn is refused", () => {
    world.combatant = { id: "c" };
    expect(keys(moveIssues(token(), walk(200, 200)))).toEqual(["exhausted"]);
    expect(moveIssues(token(), walk(30, 30))).toEqual([]);
  });
});

describe("MOV-11 — Gust of Wind's extra cost counts in the movement of the turn", () => {
  it("a 20 ft walk with 10 ft against the wind goes over a 25 ft movement left", () => {
    world.combatant = { id: "c" };
    world.cap = 25;
    expect(moveIssues(token(), walk(20, 20))).toEqual([]);
    world.windward = 10;
    expect(keys(moveIssues(token(), walk(20, 20)))).toEqual(["exhausted"]);
  });
});

describe("MOV-51 — a move may not end in another creature's space", () => {
  it("a player whose walk ends in an occupied space is refused", () => {
    world.occupied = true;
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["occupied"]);
  });
  it("opposite: a free end is not; the GM is not held back by an occupied end", () => {
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
    world.occupied = true;
    game.user.isGM = true;
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
  });
  it("forced by the player, the same path goes again, marked as forced and allowed to end on the creature", async () => {
    world.occupied = true;
    const t = token();
    expect(onPreMoveToken(t, walk(5, 5), {})).toBe(false);
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(1));
    const [, options] = t.move.mock.calls[0];
    expect(options["dnd5e-combat"]).toEqual({ forcedMove: true });
    expect(options.constrainOptions).toEqual({ ignoreTokens: true });
  });
});

describe("MOV-170 / MOV-171 — out of combat, a space held only by allies may be ended on", () => {
  beforeEach(() => { world.occupied = true; });
  it("out of combat, a space held only by allies is not refused", () => {
    world.occupants = [{ ally: true }, { ally: true }];
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
  });
  it("opposite: one creature that is not an ally on the space keeps the refusal", () => {
    world.occupants = [{ ally: true }, { ally: false }];
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["occupied"]);
  });
  it("opposite: in a started combat, an ally's space is refused as before", () => {
    world.combatant = { id: "c" };
    world.occupants = [{ ally: true }];
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["occupied"]);
  });
  it("opposite: with the setting on \"refused\", an ally's space is refused out of combat", () => {
    world.occupants = [{ ally: true }];
    world.allyMode = "refused";
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["occupied"]);
  });
});

describe("MOV-151 — a reason already forced for the same token is not asked again for 60 seconds", () => {
  it("the second refused step within 60 s goes without the window; after 60 s, or for another reason, the window again", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    world.occupied = true;
    const t = token();
    let moves = 0;
    const step = async () => {
      onPreMoveToken(t, walk(5, 5), {});
      moves++;
      await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(moves));
    };
    await step();
    expect(world.asked).toBe(1);
    now += 30_000;
    await step();
    expect(world.asked).toBe(1);
    now += 31_000;
    await step();
    expect(world.asked).toBe(2);
    world.occupied = false;
    world.grappled = true;
    await step();
    expect(world.asked).toBe(3);
  });
  it("opposite: a reason given up is asked again at once", async () => {
    world.occupied = true;
    world.answer = false;
    const t = token();
    onPreMoveToken(t, walk(5, 5), {});
    await vi.waitFor(() => expect(world.asked).toBe(1));
    onPreMoveToken(t, walk(5, 5), {});
    await vi.waitFor(() => expect(world.asked).toBe(2));
    expect(t.move).not.toHaveBeenCalled();
  });
});

describe("MOV-183 — a creature Prone in midair by its hover stands up before a player moves it", () => {
  beforeEach(() => { world.proneAloft = true; });
  it("a player's move is refused, in and out of combat, with its reason", () => {
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["proneAloft"]);
    world.combatant = {};
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["proneAloft"]);
  });
  it("forced, the same path goes again, marked as forced; given up, nothing moves", async () => {
    const t = token();
    expect(onPreMoveToken(t, walk(5, 5), {})).toBe(false);
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(1));
    expect(t.move.mock.calls[0][1]["dnd5e-combat"]).toEqual({ forcedMove: true });
    expect(onPreMoveToken(t, walk(5, 5), t.move.mock.calls[0][1])).toBe(true);
    world.answer = false;
    const other = token();
    expect(onPreMoveToken(other, walk(5, 5), {})).toBe(false);
    await new Promise(r => setTimeout(r, 0));
    expect(other.move).not.toHaveBeenCalled();
  });
  it("an engine walk asks once before it starts; accepted, the gate does not ask again but keeps its other reasons", async () => {
    const t = token();
    expect(await acceptedBeforeWalk(t)).toEqual(["proneAloft"]);
    expect(await acceptedBeforeWalk(t)).toEqual(["proneAloft"]);   // after a door: remembered
    expect(world.asked).toBe(1);
    const operation = { "dnd5e-combat": { cleared: true, accepted: ["proneAloft"] } };
    expect(onPreMoveToken(t, walk(5, 5), operation)).toBe(true);
    world.occupied = true;
    expect(onPreMoveToken(t, walk(5, 5), operation)).toBe(false);
    world.answer = false;
    expect(await acceptedBeforeWalk(token())).toBeNull();
    const asked = world.asked;
    world.answer = true;
    expect(await acceptedBeforeWalk(token(), { ask: false })).toBeNull();   // a companion that follows
    expect(world.asked).toBe(asked);
  });
  it("opposite: the GM, a push, a fall, a teleport, an Ethereal creature, or one that is not Prone in midair", async () => {
    for ( const action of ["displace", "fall", "blink"] ) expect(moveIssues(token(), walk(5, 5, action))).toEqual([]);
    world.ethereal = true;
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
    world.ethereal = false;
    game.user.isGM = true;
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
    expect(await acceptedBeforeWalk(token())).toEqual([]);
    game.user.isGM = false;
    world.proneAloft = false;
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
    expect(await acceptedBeforeWalk(token())).toEqual([]);
  });
});

describe("MOV-151 — a forced move that provokes an Opportunity Attack starts again as forced", () => {
  /** Foundry's part: each `move` goes back through the gate with its own options; the final options of the move that passes. */
  async function drag(t) {
    const passed = [];
    t.move = vi.fn(async (_waypoints, options) => {
      if ( t.move.mock.calls.length > 6 ) return false;   // the loop, cut short
      const go = onPreMoveToken(t, { ...walk(5, 5), constrainOptions: options.constrainOptions ?? {} }, options);
      if ( go ) passed.push(options);
      return go;
    });
    expect(onPreMoveToken(t, walk(5, 5), {})).toBe(false);
    await new Promise(r => setTimeout(r, 20));
    return passed;
  }
  it("Prone in midair, Grappled, movement used up, an occupied space: the window once, the attack once, then the move", async () => {
    for ( const state of [{ proneAloft: true }, { grappled: true }, { combatant: {}, cap: 0 }, { occupied: true }] ) {
      Object.assign(world, reset, state, { threats: [{}] });
      const passed = await drag(token());
      expect([world.asked, world.offered, passed.length]).toEqual([1, 1, 1]);
      expect(passed[0]["dnd5e-combat"]).toEqual({ forcedMove: true, cleared: true, offered: world.threats });
      expect(passed[0].constrainOptions?.ignoreTokens ?? false).toBe(!!state.occupied);
    }
  });
  it("a readied action on the way: both parts of the forced move keep the mark", async () => {
    Object.assign(world, { proneAloft: true, threats: [{}], split: { before: [], first: [{ x: 5 }], ready: [{}], rest: [{ x: 10 }] } });
    const t = token();
    t.move = vi.fn(async waypoints => { t._source.x = waypoints.at(-1).x; return true; });
    expect(onPreMoveToken(t, walk(10, 10), { "dnd5e-combat": { forcedMove: true } })).toBe(false);
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(2));
    expect(t.move.mock.calls.map(c => c[1]["dnd5e-combat"])).toEqual([{ forcedMove: true, cleared: true, accepted: ["occupied"] }, { forcedMove: true, offered: world.threats }]);
  });
  it("#540: stopped before the cell where it comes within range, nothing is offered and the rest is not played", async () => {
    Object.assign(world, { threats: [{}], split: { before: [], first: [{ x: 5 }, { x: 10 }], ready: [{}], rest: [{ x: 15 }] } });
    const t = token();
    t.move = vi.fn(async () => { t._source.x = 5; return true; });   // a wall after the first square
    expect(onPreMoveToken(t, walk(15, 15), {})).toBe(false);
    await new Promise(r => setTimeout(r, 20));
    expect([t.move.mock.calls.length, world.offered]).toEqual([1, 1]);   // the one before the walk (`before`), not the readied one
  });
  it("#540: walked up to that cell through an ally's space: not a refusal there, unless the walk ends on it", async () => {
    for ( const rest of [[{ x: 10 }], []] ) {
      Object.assign(world, { threats: [{}], split: { before: [], first: [{ x: 5 }], ready: [{}], rest } });
      const t = token();
      t.move = vi.fn(async waypoints => { t._source.x = waypoints.at(-1).x; return true; });
      onPreMoveToken(t, walk(10, 10), {});
      await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(1 + rest.length));
      const flags = t.move.mock.calls[0][1]["dnd5e-combat"];
      expect(flags).toEqual({ cleared: true, ...(rest.length ? { accepted: ["occupied"] } : {}) });
    }
  });
  it("#540: a later piece of a settled path is looked at again, without what was already offered", async () => {
    Object.assign(world, { threats: ["first"] });
    const t = token();
    onPreMoveToken(t, walk(10, 10), {});
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(1));
    world.continued = t.move.mock.calls[0][1]["dnd5e-combat"];
    expect(world.continued).toEqual({ cleared: true, offered: ["first"] });
    expect(onPreMoveToken(t, walk(10, 10), {})).toBe(true);   // the same one, at the turn: nothing more
    expect(world.seen.at(-1)).toEqual(["first"]);
    world.threats = ["first", "second"];   // seen from the turn only
    expect(onPreMoveToken(t, walk(10, 10), {})).toBe(false);
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(2));
    expect(t.move.mock.calls[1][1]["dnd5e-combat"].offered).toEqual(["first", "second"]);
    expect(world.offered).toBe(2);
  });
  it("opposite: the engine's own walk, settled as a whole, is not", () => {
    Object.assign(world, { threats: ["first"], continued: { cleared: true } });
    expect(onPreMoveToken(token(), walk(10, 10), {})).toBe(true);
    expect(world.seen).toEqual([]);
  });
  describe("a move with something after it (moveOnceDecided) waits for the window and the attack, then starts again itself", () => {
    /** The options of every try; `back`: what the move resolved to. */
    const run = async () => {
      const t = token(), tries = [];
      t.move = vi.fn(async (_w, options) => { tries.push(options); return onPreMoveToken(t, walk(5, 5), options); });
      const back = await moveOnceDecided(t, [{ elevation: 0 }], { constrainOptions: { ignoreWalls: true }, "dnd5e-combat": { altitude: true } });
      await new Promise(r => setTimeout(r, 5));
      return { back, tries, asked: world.asked, offered: world.offered };
    };
    it("refused then forced, with an attack: one window, one attack, its own options kept, nobody else moves it", async () => {
      Object.assign(world, { proneAloft: true, threats: [{}] });
      const { back, tries, asked, offered } = await run();
      expect([back, tries.length, asked, offered]).toEqual([true, 3, 1, 1]);
      expect(tries.at(-1)).toMatchObject({ constrainOptions: { ignoreWalls: true }, "dnd5e-combat": { altitude: true, forcedMove: true, cleared: true } });
    });
    it("given up: null, one try", async () => {
      Object.assign(world, { proneAloft: true, answer: false });
      expect(await run()).toMatchObject({ back: null, asked: 1, tries: [{}] });
    });
    it("dropped by the attack: null, one try", async () => {
      Object.assign(world, { threats: [{}], alive: false });
      expect(await run()).toMatchObject({ back: null, offered: 1, tries: [{}] });
    });
    it("opposite: nothing in the way, one try", async () => {
      expect(await run()).toMatchObject({ back: true, asked: 0, offered: 0, tries: [{}] });
    });
  });
  it("opposite: a move nothing refused starts again without the mark", async () => {
    world.threats = [{}];
    const passed = await drag(token());
    expect(passed.map(o => o["dnd5e-combat"])).toEqual([{ cleared: true, offered: world.threats }]);
    expect(world.asked).toBe(0);
  });
});

describe("a fall is not held back by reactions", () => {
  const falling = (x=0) => ({ ...walk(x, 0, "fall"), passed: { waypoints: [{ x, elevation: 0, action: "fall" }], cost: 0 } });
  it("what it triggers is offered once it has landed, its move never started again", async () => {
    world.threats = [{ token: "a", ready: true, at: 1 }];
    const t = token();
    t._source.elevation = 20;
    expect(onPreMoveToken(t, falling(), {})).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 120));
    expect(world.offered).toBe(0);
    t._source.elevation = 0;
    await vi.waitFor(() => expect(world.offered).toBe(1));
    expect(t.move).not.toHaveBeenCalled();
  });
  it("opposite: a walk, then a fall: the attack due to the walk first, then the same move with its own options", async () => {
    world.threats = ["a"];
    const t = token(), move = { ...walk(5, 5), pending: { waypoints: [{ x: 5, elevation: 0, action: "fall" }], cost: 0 } };
    expect(onPreMoveToken(t, move, { animate: false, dnd5e: { fall: { distance: 20 } } })).toBe(false);
    await vi.waitFor(() => expect(t.move).toHaveBeenCalledTimes(1));
    expect(world.offered).toBe(1);
    expect(t.move.mock.calls[0][0].map(w => w.action)).toEqual(["walk", "fall"]);
    expect(t.move.mock.calls[0][1]).toMatchObject({ animate: false, dnd5e: { fall: { distance: 20 } } });
  });
});

describe("MOV-155 — limits that hold the GM too", () => {
  beforeEach(() => { game.user.isGM = true; });
  it("crossing a barrier (Antilife Shell)", () => {
    world.barrier = { item: { name: "Antilife Shell" } };
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["barrier"]);
  });
  it("an Ethereal creature crossing a Wall of Force", () => {
    world.ethereal = true;
    world.forceWall = true;
    expect(keys(moveIssues(token(), walk(5, 5)))).toEqual(["forceWall"]);
  });
  it("leaving Compelled Duel's leash (farther than its distance and than at the start)", () => {
    world.leashes = [{ distance: 30, units: "ft", source: { name: "Paladin", x: 0 }, item: { name: "Compelled Duel" } }];
    world.distance = (x, source) => Math.abs(x - source.x);
    expect(keys(moveIssues(token(), walk(35, 35)))).toEqual(["leash"]);
    expect(moveIssues(token(), walk(25, 25))).toEqual([]);
  });
  it("opposite: a teleport or a forced move crosses the barrier; a material creature ignores the Wall of Force rule", () => {
    world.barrier = { item: { name: "Antilife Shell" } };
    expect(moveIssues(token(), walk(5, 5, "blink"))).toEqual([]);
    expect(moveIssues(token(), walk(5, 5, "displace"))).toEqual([]);
    world.barrier = null;
    world.forceWall = true;
    expect(moveIssues(token(), walk(5, 5))).toEqual([]);
  });
});
