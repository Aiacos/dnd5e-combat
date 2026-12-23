/**
 * Proofs of the Movement spec page (prive/specs/MOVEMENT.md) for standing up (MOV-62, MOV-63, MOV-64), the fall of a flier
 * that can no longer move (MOV-82) and what changes a jump (MOV-74). The runtime is loaded with the Foundry-facing modules
 * stubbed; the content entries are the shipped ones (Athlete, Second-Story Work, Monk's Focus), read by identifier.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const world = vi.hoisted(() => ({ combatant: null, movement: null, budget: {}, written: [], notices: [], handlers: new Map() }));

vi.mock("../module/scripts/adapter/content/content.mjs", async () => {
  const { FEATS } = await import("../module/scripts/content/feats.mjs");
  const { ROGUE } = await import("../module/scripts/content/rogue.mjs");
  const { MONK } = await import("../module/scripts/content/monk.mjs");
  const { CONTROL } = await import("../module/scripts/content/spells.mjs");
  const table = { ...FEATS, ...ROGUE, ...MONK, ...CONTROL };
  return { contentOf: item => ({ entry: table[item?.system?.identifier] ?? null }) };
});
vi.mock("../module/scripts/adapter/turn/turn.mjs", () => ({
  combatantFor: () => world.combatant,
  readBudget: () => world.budget,
  writeBudget: async (_c, budget) => { world.written.push(budget); world.budget = budget; },
  movementOf: () => world.movement,
  committedPosition: token => token._source
}));
vi.mock("../module/scripts/adapter/movement/units.mjs", () => ({ readUnitFactors: () => ({}), lengthIn: v => v }));
vi.mock("../module/scripts/adapter/attack/grapple.mjs", () => ({ actorOfEffect: effect => effect.parent }));
vi.mock("../module/scripts/adapter/engine/facts.mjs", () => ({ originItemOf: effect => effect?.item ?? null }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", () => ({ isFreeForm: activity => activity.free === true }));
vi.mock("../module/scripts/adapter/movement/altitude.mjs", () => ({ groundUnder: () => 0, levelAt: (_s, _e, id) => id }));
vi.mock("../module/scripts/adapter/movement/path-world.mjs", () => ({ difficultRegionsFor: () => [] }));
vi.mock("../module/scripts/core/movement/climb-system.mjs", () => ({ climbSystemOn: () => true }));
vi.mock("../module/scripts/runtime/movement/climb.mjs", () => ({ fallLikeDnd5e: async () => false, climbFallInProgress: () => false }));
vi.mock("../module/scripts/runtime/movement/altitude.mjs", () => ({ setFallAction: () => {} }));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (_key, task) => task() }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({
  route: (hook, fn) => world.handlers.set(hook, [...(world.handlers.get(hook) ?? []), fn])
}));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  loc: key => key, log: () => {}, say: async () => {},
  notice: (_token, text) => world.notices.push(text)
}));

let standUp, registerFalls, jumpRulesOf;

beforeAll(async () => {
  globalThis.game ??= {};
  globalThis.game.settings = { register() {}, get: () => "always" };
  let registerProne;
  ({ standUp, registerProne } = await import("../module/scripts/runtime/movement/prone.mjs"));
  registerProne();
  ({ registerFalls } = await import("../module/scripts/runtime/movement/falls.mjs"));
  ({ jumpRulesOf } = await import("../module/scripts/adapter/movement/jump.mjs"));
  registerFalls();
});

beforeEach(() => {
  Object.assign(world, { combatant: null, movement: null, budget: {}, written: [], notices: [] });
});

/* -------------------------------------------- */

const item = identifier => ({ type: "feat", system: { identifier } });

/** A Prone creature; `effects` lists the statuses of each effect and the item that put it, if any. */
function proneToken({ walk=30, items=[], effects=[{ statuses: ["prone"] }] }={}) {
  const list = effects.map(({ statuses, origin }, n) => ({ id: `e${n}`, statuses: new Set(statuses), item: origin ?? null, disabled: false }));
  const actor = {
    name: "Creature", items,
    get effects() { return Object.assign([...list], { filter: f => list.filter(f) }); },
    get statuses() { return new Set(list.flatMap(e => [...e.statuses])); },
    system: { attributes: { movement: { walk } } },
    deleteEmbeddedDocuments: vi.fn(async (_type, ids) => { for ( const id of ids ) list.splice(list.findIndex(e => e.id === id), 1); })
  };
  return { name: "Creature", actor };
}

describe("MOV-62 — out of combat, standing up is free, but refused when the walking Speed is 0", () => {
  it("out of combat, a Prone creature with a walking Speed stands up, and no movement is written", async () => {
    const token = proneToken();
    expect(await standUp(token)).toBe(true);
    expect(token.actor.statuses.has("prone")).toBe(false);
    expect(world.written).toEqual([]);
  });

  it("opposite: with a walking Speed of 0, it stays Prone and is told why", async () => {
    const token = proneToken({ walk: 0 });
    expect(await standUp(token)).toBe(false);
    expect(token.actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    expect(world.notices).toEqual(["Relever.noSpeed"]);
  });
});

describe("MOV-63 — Athlete makes standing up cost a fixed amount", () => {
  it("in combat, Athlete stands up for 5 ft of a 30 ft Speed; without it, for half (15 ft)", async () => {
    world.combatant = {};
    world.movement = { speed: 30, spent: 0, units: "ft" };
    expect(await standUp(proneToken({ items: [item("athlete")] }))).toBe(true);
    expect(world.written.at(-1).stood).toBe(5);
    world.budget = {};
    expect(await standUp(proneToken())).toBe(true);
    expect(world.written.at(-1).stood).toBe(15);
  });
});

describe("MOV-64 — standing up is refused while Prone comes from Unconscious or from an effect that keeps it", () => {
  it("Prone from Unconscious: nothing removed, the creature stays Prone and is told", async () => {
    const token = proneToken({ effects: [{ statuses: ["prone", "unconscious"] }] });
    expect(await standUp(token)).toBe(false);
    expect(token.actor.statuses.has("prone")).toBe(true);
    expect(world.notices).toEqual(["Relever.noSpeed"]);
  });

  it("Prone held by Tasha's Hideous Laughter: refused with the name of the spell, nothing removed", async () => {
    const laughter = { name: "Tasha's Hideous Laughter", system: { identifier: "tashas-hideous-laughter" } };
    const token = proneToken({ effects: [{ statuses: ["prone", "incapacitated"], origin: laughter }] });
    expect(await standUp(token)).toBe(false);
    expect(token.actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    expect(world.notices).toEqual(["Relever.Tenu"]);
  });

  it("opposite: a Prone that comes from a plain shove is left at once", async () => {
    expect(await standUp(proneToken({ effects: [{ statuses: ["prone"] }] }))).toBe(true);
  });
});

/* -------------------------------------------- */

/** A token of a creature that crawls while `prone.on`; `update` applies the change to the token, as Foundry would. */
function crawler(mode) {
  const prone = { on: false };
  const token = { name: "Creature", movementAction: mode, _source: { movementAction: mode }, flags: {},
    getFlag: (_scope, key) => token.flags[key] ?? null,
    update: vi.fn(async changes => {
      if ( "movementAction" in changes ) token.movementAction = token._source.movementAction = changes.movementAction;
      const flag = Object.entries(changes).find(([k]) => k.endsWith(".crawl"));
      if ( flag ) token.flags.crawl = flag[1];
    }) };
  const actor = { hasConditionEffect: key => (key === "crawl") && prone.on, getDependentTokens: () => [token] };
  return { token, actor, prone };
}
const proneChanged = async actor => { for ( const fn of world.handlers.get("createActiveEffect") ) await fn({ parent: actor }); };

describe("MOV-60, MOV-65 — Prone crawls, and the mode comes back when Prone ends; a flier stands up walking", () => {
  it("a walker knocked Prone crawls; Prone ended, it walks again", async () => {
    const { token, actor, prone } = crawler("walk");
    prone.on = true;
    await proneChanged(actor);
    expect(token.movementAction).toBe("crawl");
    prone.on = false;
    await proneChanged(actor);
    expect(token.movementAction).toBe("walk");
  });

  it("a flier knocked Prone crawls (it fell); Prone ended, it stands up walking, not flying", async () => {
    const { token, actor, prone } = crawler("fly");
    prone.on = true;
    await proneChanged(actor);
    expect(token.movementAction).toBe("crawl");
    prone.on = false;
    await proneChanged(actor);
    expect(token.movementAction).toBe("walk");
  });

  it("MOV-183: one that hovers, still aloft, takes its flying mode back; on the ground, or without hover, it walks", async () => {
    for ( const [hover, elevation, mode] of [[true, 5, "fly"], [true, 0, "walk"], [false, 5, "walk"]] ) {
      const { token, actor, prone } = crawler("fly");
      actor.system = { attributes: { movement: { hover } } };
      token._source.elevation = elevation;
      prone.on = true;
      await proneChanged(actor);
      expect(token.movementAction).toBe("crawl");
      prone.on = false;
      await proneChanged(actor);
      expect(token.movementAction).toBe(mode);
    }
  });
});

/* -------------------------------------------- */

/** A flier in the air (30 ft up) with the given statuses; `move` records the fall. */
function flier({ statuses=[], hover=false, immune=false, action="fly" }={}) {
  const scene = {};
  globalThis.canvas = { scene };
  const token = { name: "Flier", parent: scene, _source: { elevation: 30, movementAction: action }, move: vi.fn(async () => {}) };
  const actor = {
    statuses: new Set(statuses),
    system: { attributes: { movement: { fly: 60, walk: 30, hover } }, traits: { ci: { value: new Set(immune ? ["falling"] : []) } } },
    getActiveTokens: () => [token]
  };
  token.actor = actor;
  return { token, actor };
}

const effectChanged = async actor => { for ( const fn of world.handlers.get("createActiveEffect") ) await fn({ parent: actor }); };

describe("MOV-82 — a flying creature that is Grappled or Restrained falls", () => {
  it("a Grappled flier, and a Restrained one, fall to the ground", async () => {
    for ( const status of ["grappled", "restrained"] ) {
      const { token, actor } = flier({ statuses: [status] });
      await effectChanged(actor);
      expect(token.move).toHaveBeenCalledWith(expect.objectContaining({ action: "fall", elevation: 0 }), expect.anything());
    }
  });

  it("opposite: it does not fall if it can hover, cannot fall, is Ethereal, is climbing, or is not held", async () => {
    const cases = [
      flier({ statuses: ["grappled"], hover: true }),
      flier({ statuses: ["grappled"], immune: true }),
      flier({ statuses: ["grappled", "ethereal"] }),
      flier({ statuses: ["grappled"], action: "climb" }),
      flier({ statuses: [] })
    ];
    for ( const { token, actor } of cases ) {
      await effectChanged(actor);
      expect(token.move).not.toHaveBeenCalled();
    }
  });
});

/* -------------------------------------------- */

describe("MOV-74 — Athlete, Second-Story Work and Step of the Wind change the jump", () => {
  it("Athlete shortens the running start to 5 ft; Second-Story Work jumps with Dexterity; nothing else changes either", () => {
    expect(jumpRulesOf({ items: [item("athlete")], effects: [] })).toMatchObject({ runUp: 5, useDex: false });
    expect(jumpRulesOf({ items: [item("second-story-work")], effects: [] })).toMatchObject({ runUp: 10, useDex: true });
    expect(jumpRulesOf({ items: [item("alert")], effects: [] })).toMatchObject({ runUp: 10, useDex: false });
  });

  it("Step of the Wind paid with a Focus Point doubles the jump for the turn; its free form does not", async () => {
    world.combatant = {};
    const focus = { system: { identifier: "monks-focus" } };
    const use = async (activity) => { for ( const fn of world.handlers.get("dnd5e.postUseActivity") ) await fn(activity); };
    await use({ id: "0MuRZ0Ur95xQTKFq", item: focus, actor: { name: "Monk" }, free: true });
    expect(world.written).toEqual([]);
    await use({ id: "0MuRZ0Ur95xQTKFq", item: focus, actor: { name: "Monk" }, free: false });
    expect(world.written.at(-1)).toMatchObject({ jumpDouble: true });
  });
});
