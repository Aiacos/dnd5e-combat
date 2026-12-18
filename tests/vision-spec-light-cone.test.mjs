/**
 * Vision spec (prive/specs/VISION.md): the light indicator the engine publishes (ui/illumination.mjs, VIS-18) and the out-of-combat
 * cone applied to Search and passive Perception (adapter/vision/search.mjs `sightingOf`, VIS-124). The light read on the canvas and
 * the line of sight are mocked; the cone (adapter/vision/cone.mjs) and the light rules (core/vision/illumination.mjs) are real.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

vi.mock("../module/scripts/runtime/shared.mjs", () => ({ loc: k => k, log: () => {} }));
vi.mock("../module/scripts/adapter/vision/vision.mjs", async orig => ({ ...await orig(),
  canLocate: () => false, blockedBetween: () => ({}), hasLineOfSight: () => true }));
let light = { level: 2, darkened: false };
let senses = { darkvision: false, truesight: false, devilsSight: false };
vi.mock("../module/scripts/adapter/vision/illumination.mjs", async orig => ({ ...await orig(),
  lightOnToken: () => light, sensesToward: () => senses, tokenPoint: doc => ({ x: doc._source.x + 50, y: doc._source.y + 50, elevation: 0 }),
  perceivedOnToken: () => ({ perceived: 2, perceptionDisadvantage: false }) }));

let lightState, registerLightIndicator, searchCandidates, passiveObservers;
beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  ({ lightState, registerLightIndicator } = await import("../module/scripts/ui/illumination.mjs"));
  ({ searchCandidates, passiveObservers } = await import("../module/scripts/adapter/vision/search.mjs"));
});

let settings, registered;
beforeEach(() => {
  light = { level: 2, darkened: false };
  senses = { darkvision: false, truesight: false, devilsSight: false };
  settings = { lightIndicator: true, visionCones: true, coneAngles: "120" };
  registered = {};
  globalThis.game = { combats: [], settings: { register: (scope, key, data) => { registered[key] = data; },
    get: (scope, key) => { if ( key in settings ) return settings[key]; throw new Error("not registered"); } } };
  globalThis.CONFIG = { specialStatusEffects: { DEFEATED: "defeated" } };
});
afterEach(() => { for ( const k of ["game", "canvas", "CONFIG"] ) delete globalThis[k]; });

const grid = { sizeX: 100, sizeY: 100, distance: 5, units: "ft", measurePath: ([a, b]) => ({ distance: Math.hypot(b.x - a.x, b.y - a.y) / 20 }) };
let n = 0;
function token(scene, { cx=0, cy=0, disposition=-1, rotation=0, dc=null, passive=12 }={}) {
  const effects = (dc === null) ? [] : [{ disabled: false, getFlag: (s, k) => ((k === "hidden") ? { dc } : undefined) }];
  const t = { id: `t${++n}`, uuid: `Token.t${n}`, parent: scene, disposition, rotation, hidden: false, sight: { angle: 360 }, detectionModes: {},
    _source: { x: cx * 100, y: cy * 100, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined,
    actor: { type: "npc", hasPlayerOwner: false, statuses: new Set(), effects, items: [],
      system: { details: { type: { value: "humanoid" } }, skills: { prc: { passive } } } } };
  scene.tokens.push(t);
  return t;
}

describe("VIS-18 — each user can show a light indicator for their token (client setting `lightIndicator`, on by default)", () => {
  it("the setting is a client setting, on by default", () => {
    registerLightIndicator();
    expect(registered.lightIndicator).toMatchObject({ scope: "client", type: Boolean, default: true });
  });

  it("the state tells the light level at the token, and whether this user shows it", () => {
    const scene = { grid, tokens: [] };
    globalThis.canvas = { ready: true, scene };
    const me = token(scene);
    expect(lightState(me)).toMatchObject({ key: "bright", enabled: true });
    light = { level: 1, darkened: false };
    expect(lightState(me).key).toBe("dim");
    settings.lightIndicator = false;
    expect(lightState(me)).toMatchObject({ key: "dim", enabled: false });
  });

  it("what the token perceives itself is told apart when it differs (Darkvision in darkness)", () => {
    const scene = { grid, tokens: [] };
    globalThis.canvas = { ready: true, scene };
    light = { level: 0, darkened: false };
    const plain = lightState(token(scene)).tooltip;
    senses = { darkvision: true, truesight: false, devilsSight: false };
    const darkvision = lightState(token(scene)).tooltip;
    expect(plain).not.toContain("Lumiere.Vous");
    expect(darkvision).toContain("Lumiere.Vous");
  });

  it("no canvas: no state", () => {
    const scene = { grid, tokens: [] };
    globalThis.canvas = { ready: false, scene };
    expect(lightState(token(scene))).toBeNull();
  });
});

describe("VIS-124 — the cone limits Search and passive Perception as it limits sight", () => {
  // A GM creature at (0, 0) facing down; a hidden enemy in front (0, 3) and one behind (0, -3).
  function setup() {
    const scene = { grid, tokens: [] };
    globalThis.canvas = { ready: true, scene };
    const watcher = token(scene, { disposition: -1 });
    const front = token(scene, { cy: 3, disposition: 1, dc: 12 });
    const behind = token(scene, { cy: -3, disposition: 1, dc: 12 });
    return { watcher, front, behind };
  }

  it("Search: the hidden creature in front can be found by the roll, the one behind cannot", () => {
    const { watcher, front, behind } = setup();
    const seeable = Object.fromEntries(searchCandidates(watcher).map(c => [c.token.id, c.seeable]));
    expect(seeable).toEqual({ [front.id]: true, [behind.id]: false });
  });

  it("passive Perception: the watcher can notice the creature in front, not the one behind", () => {
    const { watcher, front, behind } = setup();
    expect(passiveObservers(front).find(o => o.token === watcher).seeable).toBe(true);
    expect(passiveObservers(behind).find(o => o.token === watcher).seeable).toBe(false);
  });

  it("cones off: the creature behind can be found as well", () => {
    settings.visionCones = false;
    const { watcher, behind } = setup();
    expect(searchCandidates(watcher).find(c => c.token === behind).seeable).toBe(true);
  });
});
