/**
 * Vision spec (prive/specs/VISION.md), section 6: the Search action as runtime/vision/search.mjs plays it on the searcher's client —
 * who gets the action (runtime/turn/basics.mjs), one Perception roll against every hidden enemy, who is told what, the removal of
 * Hidden (through the GM's client and its check when the searcher does not own the creature), and what neighbouring modules are told.
 * Which hidden creatures are candidates and what the searcher perceives of each (adapter/vision/search.mjs `searchCandidates`) is
 * mocked: `candidates`; the verdicts (core/vision/search.mjs) are real.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, [...(routes.get(hook) ?? []), handler]) }));
const notices = [];
vi.mock("../module/scripts/runtime/shared.mjs", () => ({
  log: () => {}, loc: (k, d) => (d ? `${k} ${JSON.stringify(d)}` : k), rolledAndShown: fn => fn(),
  notice: (token, text) => notices.push({ token: token.id, text }),
  // The owner acts itself; otherwise the request goes to the active GM's client, which runs the registered query for this user.
  viaOwnerOrGM: async (isOwner, query, handler, payload) => (isOwner ? handler(payload) : CONFIG.queries[query](payload, { user: game.user }))
}));
vi.mock("../module/scripts/runtime/queue.mjs", () => ({ enqueue: (k, fn) => fn() }));
vi.mock("../module/scripts/adapter/turn/basics.mjs", async orig => ({ ...await orig(), basicActionData: kind => ({ name: kind }),
  basicActionOf: item => item?.kind ?? null }));
vi.mock("../module/scripts/adapter/summons/familiar.mjs", () => ({ isFamiliarActor: () => false, isFamiliarToken: () => false }));
vi.mock("../module/scripts/adapter/effects/conditions.mjs", async orig => ({ ...await orig(), rangedFeatsOf: () => ({}) }));
vi.mock("../module/scripts/adapter/turn/uses.mjs", () => ({ spendItemUses: async () => {} }));
let candidates = [];
vi.mock("../module/scripts/adapter/vision/search.mjs", async orig => ({ ...await orig(), searchCandidates: () => candidates }));

await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
const { registerSearch, SEARCH_QUERY } = await import("../module/scripts/runtime/vision/search.mjs");
const { registerBasics } = await import("../module/scripts/runtime/turn/basics.mjs");
const { neighbourIssues } = await import("../module/scripts/runtime/turn/neighbour-issues.mjs");

const docs = new Map();
let info, hooks, warned;
const player = { id: "p1", isGM: false, isSelf: false };
beforeEach(() => {
  routes.clear(); notices.length = 0; candidates = []; docs.clear(); info = []; hooks = [];
  globalThis.game = { user: { id: "gm", isGM: true, isSelf: true }, actors: [], scenes: [], settings: { register: () => {}, get: () => true } };
  globalThis.CONFIG = { queries: {} };
  globalThis.ui = { notifications: { info: m => info.push(m) } };
  globalThis.Hooks = { callAll: (hook, data) => hooks.push({ hook, data }) };
  globalThis.fromUuid = async uuid => docs.get(uuid) ?? null;
  warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  registerSearch();
});
afterEach(() => { vi.restoreAllMocks(); for ( const k of ["game", "CONFIG", "ui", "Hooks", "fromUuid"] ) delete globalThis[k]; });

let n = 0;
/** A token and its actor on `scene`; `dc` hides it with that DC; `owner` the player who owns it; `isOwner` for this client. */
function creature(scene, { name=`c${++n}`, dc=null, disposition=-1, owner=null, isOwner=false, roll=15 }={}) {
  const actor = { name, uuid: `Actor.${name}`, type: "npc", isOwner, items: [], effects: [],
    testUserPermission: user => user.id === owner,
    rollSkill: vi.fn(async () => [{ total: roll }]),
    deleteEmbeddedDocuments: vi.fn(async (type, ids) => { actor.effects = actor.effects.filter(e => !ids.includes(e.id)); }) };
  if ( dc !== null ) actor.effects.push({ id: `e-${name}`, disabled: false, getFlag: (s, k) => ((k === "hidden") ? { dc } : undefined) });
  const token = { id: `t-${name}`, uuid: `Token.${name}`, name, parent: scene, disposition, actor };
  docs.set(token.uuid, token);
  scene.tokens.push(token);
  return token;
}
const candidate = (token, extra={}) => ({ id: token.uuid, token, dc: token.actor.effects[0].getFlag("dnd5e-combat", "hidden").dc,
  sensed: false, seeable: true, disadvantage: false, ...extra });
const searchBy = async searcher => {
  const activity = { item: { kind: "search" }, actor: searcher.actor, getUsageToken: () => searcher };
  for ( const h of routes.get("dnd5e.postUseActivity") ) h(activity, {});
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
};

describe("VIS-105 — Search is a base action for player characters: one Perception roll against every hidden enemy", () => {
  it("a player character is given the Search action; an NPC is given none", async () => {
    registerBasics();
    const created = [];
    const actorOf = type => ({ name: type, uuid: `Actor.${type}`, type, items: [], createEmbeddedDocuments: async (k, data) => created.push([type, data.map(d => d.name)]) });
    for ( const h of routes.get("createActor") ) await h(actorOf("character"));
    for ( const h of routes.get("createActor") ) await h(actorOf("npc"));
    expect(created).toHaveLength(1);
    expect(created[0][0]).toBe("character");
    expect(created[0][1]).toContain("search");
  });

  it("one Wisdom (Perception) roll judges every hidden enemy of the scene", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, isOwner: true, roll: 15 });
    const a = creature(scene, { dc: 12, isOwner: true });
    const b = creature(scene, { dc: 14, isOwner: true });
    candidates = [candidate(a), candidate(b)];
    await searchBy(searcher);
    expect(searcher.actor.rollSkill).toHaveBeenCalledTimes(1);
    expect(searcher.actor.rollSkill.mock.calls[0][0].skill).toBe("prc");
    expect(a.actor.effects).toEqual([]);
    expect(b.actor.effects).toEqual([]);
  });

  it("another item's use is not a Search: no roll", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, isOwner: true });
    candidates = [candidate(creature(scene, { dc: 5, isOwner: true }))];
    const activity = { item: { kind: "dash" }, actor: searcher.actor, getUsageToken: () => searcher };
    for ( const h of routes.get("dnd5e.postUseActivity") ) h(activity, {});
    await new Promise(r => setTimeout(r, 0));
    expect(searcher.actor.rollSkill).not.toHaveBeenCalled();
  });
});

describe("VIS-110 — the searcher is told who was found; creatures not found are never named", () => {
  it("one found, one not: only the found one is named", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { name: "Searcher", disposition: 1, isOwner: true, roll: 15 });
    const found = creature(scene, { name: "Found", dc: 12, isOwner: true });
    const missed = creature(scene, { name: "Missed", dc: 25, isOwner: true });
    candidates = [candidate(found), candidate(missed)];
    await searchBy(searcher);
    expect(info).toEqual([`Chercher.Trouves ${JSON.stringify({ name: "Searcher", names: "Found" })}`]);
    expect(info.join()).not.toContain("Missed");
    expect(missed.actor.effects).toHaveLength(1);
  });

  it("nothing found: said without the total (VIS-175), no creature is named", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { name: "Searcher", disposition: 1, isOwner: true, roll: 9 });
    candidates = [candidate(creature(scene, { name: "Missed", dc: 25, isOwner: true }))];
    await searchBy(searcher);
    expect(info).toEqual([`Chercher.Rien ${JSON.stringify({ name: "Searcher" })}`]);
  });
});

describe("VIS-109 / VIS-78 — a creature found loses Hidden; the GM's client removes it after checking the request", () => {
  it("the searcher owns the creature found: Hidden is removed at once", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, isOwner: true, roll: 15 });
    const hidden = creature(scene, { dc: 10, isOwner: true });
    candidates = [candidate(hidden)];
    await searchBy(searcher);
    expect(hidden.actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", [`e-${hidden.name}`]);
    expect(hidden.actor.effects).toEqual([]);
  });

  it("a player's searcher finds a GM creature: the GM's client checks the request and removes Hidden", async () => {
    game.user = player;
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, owner: "p1", isOwner: true, roll: 15 });
    const hidden = creature(scene, { dc: 10, isOwner: false });
    candidates = [candidate(hidden)];
    await searchBy(searcher);
    expect(hidden.actor.effects).toEqual([]);
    expect(warned).not.toHaveBeenCalled();
  });

  it("a request from a player for a searcher it does not own, or for a creature not hidden, is refused, with no way to force it", async () => {
    const scene = { tokens: [] };
    const someoneElse = creature(scene, { disposition: 1, owner: "p2" });
    const hidden = creature(scene, { dc: 10 });
    const ally = creature(scene, { disposition: 1, dc: 10, owner: "p1" });
    const ask = (searcher, target) => CONFIG.queries[SEARCH_QUERY]({ target: target.uuid, searcher: searcher.uuid }, { user: player });
    expect(await ask(someoneElse, hidden)).toBe(0);
    expect(hidden.actor.effects).toHaveLength(1);
    const mine = creature(scene, { disposition: 1, owner: "p1" });
    expect(await ask(mine, ally)).toBe(0);
    expect(ally.actor.effects).toHaveLength(1);
    expect(warned).toHaveBeenCalledTimes(2);
    expect(await ask(mine, hidden)).toBe(1);
    expect(hidden.actor.effects).toEqual([]);
  });
});

describe("VIS-111 — after a Search the engine tells neighbouring modules: the searched event and the shared issues list", () => {
  it("the searched event carries the searcher, its roll and total, and the creatures found", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, isOwner: true, roll: 15 });
    const found = creature(scene, { dc: 12, isOwner: true });
    candidates = [candidate(found), candidate(creature(scene, { dc: 25, isOwner: true }))];
    await searchBy(searcher);
    const searched = hooks.filter(h => h.hook === "dnd5e-combat.searched");
    expect(searched).toHaveLength(1);
    expect(searched[0].data).toMatchObject({ actor: searcher.actor, token: searcher, total: 15, found: [found] });
  });

  it("the searched event comes even when nothing is found", async () => {
    const scene = { tokens: [] };
    const searcher = creature(scene, { disposition: 1, isOwner: true, roll: 3 });
    await searchBy(searcher);
    expect(hooks.filter(h => h.hook === "dnd5e-combat.searched").map(h => h.data.found)).toEqual([[]]);
  });

  it("the shared issues list: a neighbour's reason against a Search use is read back; what is not a string is dropped", () => {
    globalThis.Hooks = { callAll: (hook, data) => { if ( (hook === "dnd5e-combat.useIssues") && (data.basicAction === "search") ) data.reasons.push("a reason", 3, ""); } };
    expect(neighbourIssues({ item: { kind: "search" }, actor: {} }, { inCombat: false })).toEqual(["a reason"]);
    expect(neighbourIssues({ item: { kind: "dash" }, actor: {} })).toEqual([]);
  });
});

describe("VIS-112 to VIS-114 — a neighbour makes the Search roll wait", () => {
  const settle = () => new Promise(r => setTimeout(r, 0)).then(() => new Promise(r => setTimeout(r, 0)));
  /** A neighbour pushing `waits` on every Search, the hooks still recorded; a scene whose tokens can be looked up. */
  function setup(...waits) {
    globalThis.Hooks = { callAll: (hook, data) => { hooks.push({ hook, data }); if ( hook === "dnd5e-combat.beforeSearch" ) data.waits.push(...waits); } };
    const scene = { tokens: [] };
    scene.tokens.has = id => scene.tokens.some(t => t.id === id);
    return { scene, searcher: creature(scene, { name: "Searcher", disposition: 1, isOwner: true, roll: 15 }) };
  }
  const searched = () => hooks.filter(h => h.hook === "dnd5e-combat.searched").length;
  const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

  it("the roll waits for every neighbour, then judges the creatures hidden at that moment", async () => {
    const a = deferred(), b = deferred();
    const { scene, searcher } = setup(a.promise, b.promise);
    await searchBy(searcher);
    a.resolve(true);
    await settle();
    expect(searcher.actor.rollSkill).not.toHaveBeenCalled();
    const late = creature(scene, { dc: 10, isOwner: true });
    candidates = [candidate(late)];
    b.resolve();
    await settle();
    expect(searcher.actor.rollSkill).toHaveBeenCalledTimes(1);
    expect(late.actor.effects).toEqual([]);
    expect(searched()).toBe(1);
    expect(hooks[0].data).toMatchObject({ actor: searcher.actor, token: searcher });
  });

  it("interrupted: no roll, nobody found, no searched event", async () => {
    const { scene, searcher } = setup(Promise.resolve(true), Promise.resolve(false));
    const hidden = creature(scene, { dc: 5, isOwner: true });
    candidates = [candidate(hidden)];
    await searchBy(searcher);
    await settle();
    expect(searcher.actor.rollSkill).not.toHaveBeenCalled();
    expect(hidden.actor.effects).toHaveLength(1);
    expect(searched()).toBe(0);
  });

  it("the searcher's token gone during the wait: no roll", async () => {
    const a = deferred();
    const { scene, searcher } = setup(a.promise);
    await searchBy(searcher);
    scene.tokens.length = 0;
    a.resolve(true);
    await settle();
    expect(searcher.actor.rollSkill).not.toHaveBeenCalled();
  });

  it("a wait that fails does not lose the Search: the roll is made", async () => {
    const { searcher } = setup(Promise.reject(new Error("broken neighbour")));
    await searchBy(searcher);
    await settle();
    expect(searcher.actor.rollSkill).toHaveBeenCalledTimes(1);
  });

  it("a second Search during the wait: told, no second roll; once over, Search works again", async () => {
    const a = deferred();
    const { searcher } = setup(a.promise);
    await searchBy(searcher);
    await searchBy(searcher);
    expect(info).toEqual([`Chercher.EnCours ${JSON.stringify({ name: "Searcher" })}`]);
    a.resolve(true);
    await settle();
    expect(searcher.actor.rollSkill).toHaveBeenCalledTimes(1);
    await searchBy(searcher);
    await settle();
    expect(searcher.actor.rollSkill).toHaveBeenCalledTimes(2);
  });
});

describe("VIS-115 — a neighbour that found something with the same roll: no « finds nothing »", () => {
  const settle = async () => { for ( let i = 0; i < 4; i++ ) await new Promise(r => setTimeout(r, 0)); };
  /** A neighbour pushing `answers` into every searched event; a Search with a total of 9. */
  function setup(...answers) {
    globalThis.Hooks = { callAll: (hook, data) => { hooks.push({ hook, data }); if ( hook === "dnd5e-combat.searched" ) data.alsoFound.push(...answers); } };
    const scene = { tokens: [] };
    return { scene, searcher: creature(scene, { name: "Searcher", disposition: 1, isOwner: true, roll: 9 }) };
  }
  const nothing = `Chercher.Rien ${JSON.stringify({ name: "Searcher" })}`;

  it("found elsewhere, no creature: neither the line nor the floating « Nothing »", async () => {
    const { searcher } = setup(Promise.resolve(false), Promise.resolve(true));
    await searchBy(searcher);
    await settle();
    expect(info).toEqual([]);
    expect(notices).toEqual([]);
  });

  it("nothing is said before every neighbour has answered", async () => {
    let answer;
    const { searcher } = setup(new Promise(r => { answer = r; }));
    await searchBy(searcher);
    await settle();
    expect(info).toEqual([]);
    answer(false);
    await settle();
    expect(info).toEqual([nothing]);
    expect(notices.map(n => n.text.key)).toEqual(["Retour.Action.Rien"]);
  });

  it("no neighbour found anything, or one failed or answered something else than true: the line stays, as with no neighbour", async () => {
    for ( const answers of [() => [], () => [Promise.resolve(false)], () => [Promise.reject(new Error("broken neighbour"))], () => [Promise.resolve(undefined), Promise.resolve({ found: 0 })]] ) {
      info = []; notices.length = 0;
      const { searcher } = setup(...answers());
      await searchBy(searcher);
      await settle();
      expect(info).toEqual([nothing]);
      expect(notices.map(n => n.text.key)).toEqual(["Retour.Action.Rien"]);
    }
  });

  it("a neighbour that never answers: « finds nothing » is said after 100 seconds, not before", async () => {
    vi.useFakeTimers();
    try {
      const { searcher } = setup(new Promise(() => {}), Promise.resolve(false));
      searchBy(searcher);
      await vi.advanceTimersByTimeAsync(95000);   // longer than Loot & Trade's own patience
      expect(info).toEqual([]);
      await vi.advanceTimersByTimeAsync(6000);
      expect(info).toEqual([nothing]);
      expect(notices.map(n => n.text.key)).toEqual(["Retour.Action.Rien"]);
    } finally { vi.useRealTimers(); }
  });

  it("a creature found and a neighbour that fails: the failure is caught", async () => {
    const lost = [];
    const note = reason => lost.push(reason.message);
    process.on("unhandledRejection", note);
    try {
      const { scene, searcher } = setup(new Promise((_, reject) => setTimeout(reject, 5, new Error("broken neighbour"))));
      candidates = [candidate(creature(scene, { name: "Found", dc: 5, isOwner: true }))];
      await searchBy(searcher);
      await new Promise(resolve => setTimeout(resolve, 40));
      expect(lost).toEqual([]);
      expect(info).toHaveLength(1);
    } finally { process.off("unhandledRejection", note); }
  });

  it("a creature found too: told at once, whatever the neighbours answer", async () => {
    const { scene, searcher } = setup(new Promise(() => {}));
    candidates = [candidate(creature(scene, { name: "Found", dc: 5, isOwner: true }))];
    await searchBy(searcher);
    await settle();
    expect(info).toEqual([`Chercher.Trouves ${JSON.stringify({ name: "Searcher", names: "Found" })}`]);
    expect(notices.map(n => n.text.key)).toEqual(["Chercher.Trouve", "Retour.Action.Trouve"]);
  });
});

describe("VIS-175 — the Perception roll of the Search action is hidden from every player", () => {
  const scene = () => ({ tokens: [] });

  it("the roll is a blind message (a mode the core knows), marked hidden, with or without added dice", async () => {
    const searcher = creature(scene(), { name: "Searcher", disposition: 1, isOwner: true });
    await searchBy(searcher);
    const [config, dialog, message] = searcher.actor.rollSkill.mock.calls[0];
    expect(message).toEqual({ rollMode: "blind" });
    expect(dialog).toEqual({ configure: false });
    expect(config.rolls).toEqual([{ options: { "dnd5e-combat": { hidden: true } } }]);
  });

  it("no text shown names the total, a creature found or not; the neighbours still receive it", async () => {
    for ( const dc of [5, 99] ) {
      info = []; notices.length = 0; hooks.length = 0;
      const s = scene();
      const searcher = creature(s, { name: "Searcher", disposition: 1, isOwner: true, roll: 47 });
      candidates = [candidate(creature(s, { name: "Foe", dc, isOwner: true }))];
      await searchBy(searcher);
      expect(info).toHaveLength(1);
      expect(JSON.stringify([info, notices])).not.toContain("47");
      expect(hooks.find(h => h.hook === "dnd5e-combat.searched").data.total).toBe(47);
    }
  });

  it("no language quotes a total in « finds nothing »", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = new URL("../module/lang/", import.meta.url);
    for ( const file of readdirSync(dir).filter(f => f.endsWith(".json")) ) {
      expect(JSON.parse(readFileSync(new URL(file, dir), "utf8"))["DND5ECOMBAT.Chercher.Rien"] ?? "", file).not.toContain("{total}");
    }
  });

  it("3D dice: blank on a client that may not read the Search roll; untouched for a GM, and for any other roll", () => {
    const play = (isContentVisible, options) => {
      game.messages = new Map([["m1", { isContentVisible, rolls: [{ options }] }]]);
      const context = { roll: {} };
      for ( const h of routes.get("diceSoNiceRollStart") ) h("m1", context);
      return context.roll.ghost === true;
    };
    const hidden = { "dnd5e-combat": { hidden: true } };
    expect(play(false, hidden)).toBe(true);
    expect(play(true, hidden)).toBe(false);
    expect(play(false, {})).toBe(false);
    for ( const h of routes.get("diceSoNiceRollStart") ) expect(() => h(null, { roll: {} })).not.toThrow();
  });
});
