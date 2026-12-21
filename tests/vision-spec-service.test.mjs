/**
 * Vision spec (prive/specs/VISION.md), section 2: simulated vision in or out of service. The real adapter/vision/vision.mjs decides
 * whether the engine answers "who sees whom"; runtime/vision/vision.mjs checks the core's vision interface at `ready`, warns the GM
 * when a piece is missing and keeps the vision out of service. The router is mocked to reach the `ready` handler; cover and the
 * declared senses are mocked (they are not what is checked here).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

const routes = new Map();
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, handler) => routes.set(hook, handler) }));
vi.mock("../module/scripts/runtime/shared.mjs", () => ({ log: () => {} }));
vi.mock("../module/scripts/adapter/attack/cover.mjs", () => ({ checkCoverApi: () => [], setCoverAvailable: () => {},
  setProneCoverRule: () => {}, setCreatureCover: () => {}, coverBodies: () => [], rectOf: () => null, bodySpaceOf: () => ({}), lineHeights: () => [] }));
vi.mock("../module/scripts/adapter/vision/senses.mjs", () => ({ forgetSenses: () => {}, sensedBy: () => null, mutedSensesOf: () => [] }));

let vision, registerVision, enemiesSeeing, frightenedSourceSeen;

beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  vision = await import("../module/scripts/adapter/vision/vision.mjs");
  ({ registerVision } = await import("../module/scripts/runtime/vision/vision.mjs"));
  ({ enemiesSeeing } = await import("../module/scripts/adapter/vision/hide.mjs"));
  ({ frightenedSourceSeen } = await import("../module/scripts/adapter/effects/conditions.mjs"));
});

/** The core pieces checkVisionApi asks for, all present; `without` names the one to take away. */
function coreWith({ without=null }={}) {
  const fn = name => (name === without) ? undefined : function() {};
  globalThis.foundry = {
    canvas: {
      placeables: { Token: { prototype: { _getVisionSourceData: fn("Token#_getVisionSourceData"), _getVisionBlindedStates: fn("Token#_getVisionBlindedStates") } } },
      perception: { DetectionMode: { prototype: { testVisibility: fn("DetectionMode#testVisibility") } } }
    },
    documents: { TokenDocument: { prototype: { getVisibilityTestPoints: fn("TokenDocument#getVisibilityTestPoints") } } },
    utils: { throttle: f => f, debounce: f => f }
  };
  globalThis.CONFIG = { Canvas: { visionSourceClass: (without === "CONFIG.Canvas.visionSourceClass") ? undefined : class {} },
    specialStatusEffects: { DEFEATED: "dead" } };
}

let warned;
beforeEach(() => {
  routes.clear();
  warned = [];
  globalThis.game = { user: { isGM: true }, i18n: { format: (k, d) => `${k} ${d.missing}`, localize: k => k },
    settings: { register: () => {}, get: () => true } };
  globalThis.ui = { notifications: { warn: m => warned.push(m) } };
  globalThis.Hooks = { callAll: () => {} };
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  for ( const k of ["game", "ui", "Hooks", "foundry", "CONFIG"] ) delete globalThis[k];
  vision.setVisionAvailable(false);
});

describe("VIS-26 — without the game's vision interface, simulated vision stays out of service and the GM is warned", () => {
  it("a missing piece of the core's vision interface is named; with every piece there, nothing is", () => {
    coreWith();
    expect(vision.checkVisionApi()).toEqual([]);
    coreWith({ without: "DetectionMode#testVisibility" });
    expect(vision.checkVisionApi()).toEqual(["DetectionMode#testVisibility"]);
    coreWith({ without: "CONFIG.Canvas.visionSourceClass" });
    expect(vision.checkVisionApi()).toEqual(["CONFIG.Canvas.visionSourceClass"]);
  });

  it("at ready, a missing piece: the GM gets a warning naming it and the vision stays out of service, setting on", () => {
    coreWith({ without: "Token#_getVisionSourceData" });
    registerVision();
    routes.get("ready")();
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain("Token#_getVisionSourceData");
    expect(vision.isVisionAvailable()).toBe(false);
  });

  it("at ready, every piece there: no warning, and the vision is in service", () => {
    coreWith();
    registerVision();
    routes.get("ready")();
    expect(warned).toEqual([]);
    expect(vision.isVisionAvailable()).toBe(true);
  });

  it("a player is not warned, the vision still stays out of service", () => {
    coreWith({ without: "TokenDocument#getVisibilityTestPoints" });
    game.user.isGM = false;
    registerVision();
    routes.get("ready")();
    expect(warned).toEqual([]);
    expect(vision.isVisionAvailable()).toBe(false);
  });
});

describe("VIS-25 — with the `vision` setting off, the engine gives no answer about sight", () => {
  it("the setting off keeps the vision out of service even with the whole interface there; on, it is in service", () => {
    coreWith();
    game.settings.get = (scope, key) => key !== "vision";
    registerVision();
    routes.get("ready")();
    expect(vision.isVisionAvailable()).toBe(false);
    game.settings.get = () => true;
    routes.get("ready")();
    expect(vision.isVisionAvailable()).toBe(true);
  });

  const scene = { tokens: [] };
  const hider = { id: "h", parent: scene, actor: { items: [] } };
  const enemy = { id: "e", parent: scene, hidden: false, disposition: -1, actor: { statuses: new Set(), items: [] } };
  scene.tokens.push(hider, enemy);

  it("out of service: Hide gets no answer (null) on who sees; in service it is judged (a list)", () => {
    coreWith();
    vision.setVisionAvailable(false);
    expect(enemiesSeeing(hider)).toBeNull();
    vision.setVisionAvailable(true);
    expect(Array.isArray(enemiesSeeing(hider))).toBe(true);
  });

  it("out of service: whether a Frightened creature sees its fear's source gets no answer (null), so the condition counts alone", () => {
    coreWith();
    const frightened = { actor: { statuses: new Set(["frightened"]), effects: [] } };
    vision.setVisionAvailable(false);
    expect(frightenedSourceSeen(frightened)).toBeNull();
  });

  it("out of service: whether a point is seen gets no answer (null)", () => {
    coreWith();
    vision.setVisionAvailable(false);
    expect(vision.canSeePoint({ id: "o" }, { x: 0, y: 0 })).toBeNull();
  });
});
