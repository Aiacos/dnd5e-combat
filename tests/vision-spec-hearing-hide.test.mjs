/**
 * Vision spec (prive/specs/VISION.md), sections 4 and 5: what is heard (adapter/vision/hearing.mjs `canHear`) and which enemies count
 * as seeing a creature that tries to hide (adapter/vision/hide.mjs `enemiesSeeing`). The sight judgement itself is mocked: every
 * creature locates every other, so what is checked is who is counted, not who sees.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({
  canLocate: () => true, isVisionAvailable: () => true, blockedBetween: () => ({}), isSenseless: () => false
}));

let canHear, enemiesSeeing, passiveObservers;
beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  ({ canHear } = await import("../module/scripts/adapter/vision/hearing.mjs"));
  ({ enemiesSeeing } = await import("../module/scripts/adapter/vision/hide.mjs"));
  ({ passiveObservers } = await import("../module/scripts/adapter/vision/search.mjs"));
});

beforeEach(() => {
  globalThis.game = { settings: { get: () => { throw new Error("not registered"); } } };
  globalThis.CONFIG = { Canvas: { polygonBackends: {} }, specialStatusEffects: { DEFEATED: "defeated" } };
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; delete globalThis.canvas; });

const grid = { sizeX: 100, sizeY: 100, distance: 5, units: "ft", measurePath: ([a, b]) => ({ distance: Math.hypot(b.x - a.x, b.y - a.y) / 20 }) };
let n = 0;
/** A token on `scene`, at square `cx`; `actor` fields; `flags` of the token; `level` its scene level. */
function token(scene, { cx=0, disposition=-1, statuses=[], type="humanoid", custom=null, flags={}, hidden=false, level=null, includedIn=() => true }={}) {
  const t = { id: `t${++n}`, uuid: `Token.t${n}`, parent: scene, disposition, hidden, level, flags, includedInLevel: includedIn,
    _source: { x: cx * 100, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: (scope, key) => flags[scope]?.[key],
    actor: { type: "npc", statuses: new Set(statuses), effects: [], items: [],
      system: { details: { type: { value: custom ? "custom" : type, custom } } } } };
  scene.tokens.push(t);
  return t;
}
const sceneOf = (levels=null) => ({ grid, tokens: [], levels });

describe("VIS-63 — an object or a trap is never heard, nor a creature on another level the observer cannot see into", () => {
  it("a creature on the same level is heard", () => {
    const scene = sceneOf();
    expect(canHear(token(scene), token(scene, { cx: 3 }))).toBe(true);
  });

  it("a token marked as an object of the engine is not heard", () => {
    const scene = sceneOf();
    expect(canHear(token(scene), token(scene, { cx: 3, flags: { "dnd5e-combat": { object: true } } }))).toBe(false);
  });

  it("a trap (custom creature type « Trap ») is not heard", () => {
    const scene = sceneOf();
    expect(canHear(token(scene), token(scene, { cx: 3, custom: "Trap" }))).toBe(false);
  });

  it("on another level the observer cannot see into: not heard; a level it can see into: heard", () => {
    const own = { id: "L1" };
    const scene = sceneOf({ get: id => (id === "L1" ? own : null) });
    const observer = token(scene, { level: "L1" });
    expect(canHear(observer, token(scene, { cx: 3, level: "L2", includedIn: () => false }))).toBe(false);
    expect(canHear(observer, token(scene, { cx: 3, level: "L2", includedIn: level => level === own }))).toBe(true);
  });
});

describe("VIS-71 — only enemies able to act count as seeing the creature that tries to hide", () => {
  it("an enemy that sees counts; an ally that sees does not", () => {
    const scene = sceneOf();
    const hider = token(scene, { disposition: 1 });
    const enemy = token(scene, { cx: 2, disposition: -1 });
    token(scene, { cx: 3, disposition: 1 });
    expect(enemiesSeeing(hider)).toEqual([enemy]);
  });

  it("a GM-hidden enemy, an object, a defeated enemy and one Incapacitated, Unconscious, Paralyzed, Petrified, Stunned or dead do not count", () => {
    const scene = sceneOf();
    const hider = token(scene, { disposition: 1 });
    token(scene, { cx: 2, hidden: true });
    token(scene, { cx: 3, flags: { "dnd5e-combat": { object: true } } });
    for ( const s of ["incapacitated", "unconscious", "paralyzed", "petrified", "stunned", "dead", "defeated"] ) token(scene, { cx: 4, statuses: [s] });
    expect(enemiesSeeing(hider)).toEqual([]);
    const able = token(scene, { cx: 5, statuses: ["prone", "frightened"] });
    expect(enemiesSeeing(hider)).toEqual([able]);
  });
});

describe("VIS-101 — passive Perception is judged for each enemy able to act", () => {
  it("each enemy able to act, with its passive Perception; not allies, GM-hidden, objects, defeated or out-of-action enemies", () => {
    const scene = sceneOf();
    globalThis.canvas = { ready: true, scene };
    const hider = token(scene, { disposition: 1 });
    const enemy = token(scene, { cx: 2 });
    enemy.actor.system.skills = { prc: { passive: 13 } };
    token(scene, { cx: 3, disposition: 1 });
    token(scene, { cx: 4, hidden: true });
    token(scene, { cx: 5, flags: { "dnd5e-combat": { object: true } } });
    for ( const s of ["incapacitated", "unconscious", "paralyzed", "petrified", "stunned", "dead", "defeated"] ) token(scene, { cx: 6, statuses: [s] });
    expect(passiveObservers(hider).map(o => [o.token, o.passive])).toEqual([[enemy, 13]]);
  });

  it("on a scene the GM is not showing: nobody is judged", () => {
    const scene = sceneOf();
    globalThis.canvas = { ready: true, scene: sceneOf() };
    const hider = token(scene, { disposition: 1 });
    token(scene, { cx: 2 });
    expect(passiveObservers(hider)).toEqual([]);
  });
});

describe("VIS-143 — \"enemy\" on the vision page follows the factions: same faction, whatever the disposition, is never an enemy", () => {
  let refreshFactionTable, hiddenFrom, searchCandidates;
  beforeAll(async () => {
    ({ refreshFactionTable } = await import("../module/scripts/adapter/table/factions.mjs"));
    ({ hiddenFrom } = await import("../module/scripts/adapter/vision/stealth.mjs"));
    ({ searchCandidates } = await import("../module/scripts/adapter/vision/search.mjs"));
  });
  afterEach(() => refreshFactionTable(null));

  const faction = id => ({ "dnd5e-combat": { faction: id } });
  /** A hider of faction `undead` (Friendly) hidden at DC 15, and a watcher of faction `mine` with the opposite disposition. */
  const pair = mine => {
    const scene = sceneOf();
    globalThis.canvas = { ready: true, scene };
    refreshFactionTable(null);
    const hider = token(scene, { disposition: 1, flags: faction("undead") });
    hider.actor.effects = [{ disabled: false, getFlag: (s, k) => ((k === "hidden") ? { dc: 15 } : undefined) }];
    const watcher = token(scene, { cx: 2, disposition: -1, flags: faction(mine) });
    watcher.actor.system.skills = { prc: { passive: 13 } };
    return { hider, watcher };
  };

  it("same faction, opposite dispositions: Hidden does not hide from it, and it does not count against Hide, passive Perception or Search", () => {
    const { hider, watcher } = pair("undead");
    expect(hiddenFrom(watcher, hider)).toBe(false);
    expect(enemiesSeeing(hider)).toEqual([]);
    expect(passiveObservers(hider)).toEqual([]);
    expect(searchCandidates(watcher)).toEqual([]);
  });

  it("factions with no relation set: the opposite dispositions make them enemies on all four counts", () => {
    const { hider, watcher } = pair("fiends");
    expect(hiddenFrom(watcher, hider)).toBe(true);
    expect(enemiesSeeing(hider)).toEqual([watcher]);
    expect(passiveObservers(hider).map(o => o.token)).toEqual([watcher]);
    expect(searchCandidates(watcher).map(c => c.token)).toEqual([hider]);
  });
});
