/**
 * Performance pass on the sight tests: `canHear` evaluates the free refusals before the range and the wall tests, and the settings it
 * reads are kept in memory (adapter/settings.mjs `settingCached`). Same answers as before for every case, and the setting is read
 * again after a change.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";

let senseless = false;
let silence = false;
vi.mock("../module/scripts/adapter/vision/vision.mjs", () => ({
  canLocate: () => true, isVisionAvailable: () => true, blockedBetween: () => ({ silence }), isSenseless: () => senseless
}));

let canHear, settingCached, forgetSettings;
let reads = 0;
let range = "";
beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  ({ canHear } = await import("../module/scripts/adapter/vision/hearing.mjs"));
  ({ settingCached, forgetSettings } = await import("../module/scripts/adapter/settings.mjs"));
});

beforeEach(() => {
  senseless = false; silence = false; reads = 0; range = "";
  globalThis.game = { settings: { get: (scope, key) => { reads += 1; if ( key === "hearingRange" ) return range; throw new Error("not registered"); } } };
  globalThis.CONFIG = { Canvas: { polygonBackends: {} }, specialStatusEffects: { DEFEATED: "defeated" },
    DND5E: { movementUnits: { ft: { conversion: 1 } } } };
  globalThis.Roll = { replaceFormulaData: text => text, safeEval: text => Number(text) };
  forgetSettings();
});
afterEach(() => { delete globalThis.game; delete globalThis.CONFIG; delete globalThis.Roll; });

const grid = { sizeX: 100, sizeY: 100, distance: 5, units: "ft", measurePath: ([a, b]) => ({ distance: Math.hypot(b.x - a.x, b.y - a.y) / 20 }) };
function token(scene, { cx=0, statuses=[], hidden=false, hiddenDc=null }={}) {
  const effects = hiddenDc === null ? [] : [{ disabled: false, getFlag: (s, k) => (k === "hidden" ? { dc: hiddenDc } : undefined) }];
  const t = { id: `t${scene.tokens.length}`, parent: scene, hidden, level: null, flags: {}, includedInLevel: () => true,
    _source: { x: cx * 100, y: 0, width: 1, height: 1, elevation: 0 }, getFlag: () => undefined,
    actor: { type: "npc", statuses: new Set(statuses), effects, items: [], getRollData: () => ({}),
      system: { details: { type: { value: "humanoid", custom: null } } } } };
  scene.tokens.push(t);
  return t;
}
const sceneOf = () => ({ grid, tokens: [], levels: null });

describe("canHear: same answers whatever the order of the tests", () => {
  it("plain audible: heard", () => {
    const scene = sceneOf();
    expect(canHear(token(scene), token(scene, { cx: 3 }))).toBe(true);
  });
  it("dead target, GM-hidden target, target hidden by Stealth: not heard", () => {
    const scene = sceneOf();
    const observer = token(scene);
    expect(canHear(observer, token(scene, { cx: 3, statuses: ["dead"] }))).toBe(false);
    expect(canHear(observer, token(scene, { cx: 3, hidden: true }))).toBe(false);
    expect(canHear(observer, token(scene, { cx: 3, hiddenDc: 15 }))).toBe(false);
  });
  it("deafened or senseless observer: hears nothing", () => {
    const scene = sceneOf();
    const target = token(scene, { cx: 3 });
    expect(canHear(token(scene, { statuses: ["deafened"] }), target)).toBe(false);
    senseless = true;
    expect(canHear(token(scene), target)).toBe(false);
  });
  it("out of range: not heard; in range: heard", () => {
    const scene = sceneOf();
    const observer = token(scene);
    range = "10";
    expect(canHear(observer, token(scene, { cx: 3 }))).toBe(false);   // 15 ft away
    expect(canHear(observer, token(scene, { cx: 1 }))).toBe(true);    // 5 ft away
  });
  it("Silence between them: not heard", () => {
    const scene = sceneOf();
    silence = true;
    expect(canHear(token(scene), token(scene, { cx: 3 }))).toBe(false);
  });
  it("a refused hearer does not run the collision tests", () => {
    const scene = sceneOf();
    const testSurfaceCollision = vi.fn(() => false);
    scene.testSurfaceCollision = testSurfaceCollision;
    canHear(token(scene), token(scene, { cx: 3, statuses: ["dead"] }));
    expect(testSurfaceCollision).not.toHaveBeenCalled();
    canHear(token(scene), token(scene, { cx: 3 }));
    expect(testSurfaceCollision).toHaveBeenCalledTimes(1);
  });
});

describe("settingCached", () => {
  it("reads the setting once, then the new value after forgetSettings", () => {
    range = "10";
    expect(settingCached("hearingRange", "x")).toBe("10");
    range = "20";
    expect(settingCached("hearingRange", "x")).toBe("10");
    expect(reads).toBe(1);
    forgetSettings();
    expect(settingCached("hearingRange", "x")).toBe("20");
  });
  it("a setting not registered yet gives the fallback and is read again next time", () => {
    expect(settingCached("missing", "fb")).toBe("fb");
    globalThis.game.settings.get = () => "now";
    expect(settingCached("missing", "fb")).toBe("now");
  });
});
