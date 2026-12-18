/**
 * Vision spec (prive/specs/VISION.md), section 7: the out-of-combat vision cone of a GM creature, read by adapter/vision/cone.mjs on
 * synthetic tokens. Grid of 100 px squares of 5 ft; rotation 0 faces down (+y), the core's convention.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";

let coneOf, outsideCone;
beforeAll(async () => {
  await import("../module/scripts/adapter/content/content.mjs");   // import order of the adapters' circular imports
  ({ coneOf, outsideCone } = await import("../module/scripts/adapter/vision/cone.mjs"));
});

let angles;
beforeEach(() => {
  angles = "120; beast 150; ooze 360; plant 360";
  globalThis.game = { combats: [], settings: { get: (scope, key) => (key === "visionCones") ? true : (key === "coneAngles") ? angles : undefined } };
});
afterEach(() => { delete globalThis.game; });

const grid = { sizeX: 100, sizeY: 100, distance: 5, units: "ft",
  measurePath: ([a, b]) => ({ distance: Math.hypot(b.x - a.x, b.y - a.y) / 100 * 5 }) };
const scene = { grid };
/** A token at square (cx, cy) of `size` squares; `type` its creature type; `flag` its cone flag; `sight` its own vision angle. */
function token({ cx=0, cy=0, size=1, type="humanoid", flag, sight=360, rotation=0, modes={} }={}) {
  return { id: `t${cx}-${cy}`, parent: scene, rotation, sight: { angle: sight }, detectionModes: modes,
    _source: { x: cx * 100, y: cy * 100, width: size, height: size, elevation: 0 },
    getFlag: (scope, key) => ((key === "coneAngle") ? flag : undefined),
    actor: { type: "npc", hasPlayerOwner: false, system: { details: { type: { value: type } } } } };
}

describe("VIS-121 — the cone's angle: the setting by creature type, a token flag, a narrower angle on the token's own vision", () => {
  it("the setting gives the angle by creature type, the default otherwise", () => {
    expect(coneOf(token({ type: "humanoid" })).angle).toBe(120);
    expect(coneOf(token({ type: "beast" })).angle).toBe(150);
    angles = "90; beast 200";
    expect(coneOf(token({ type: "humanoid" })).angle).toBe(90);
    expect(coneOf(token({ type: "beast" })).angle).toBe(200);
  });

  it("a type the setting gives 360 has no cone", () => {
    expect(coneOf(token({ type: "ooze" }))).toBeNull();
  });

  it("the token flag wins over the setting", () => {
    expect(coneOf(token({ type: "beast", flag: 60 })).angle).toBe(60);
    expect(coneOf(token({ type: "humanoid", flag: 360 }))).toBeNull();
  });

  it("a narrower angle on the token's own vision wins; a wider one does not", () => {
    expect(coneOf(token({ type: "humanoid", sight: 45 })).angle).toBe(45);
    expect(coneOf(token({ type: "humanoid", sight: 200 })).angle).toBe(120);
    expect(coneOf(token({ flag: 90, sight: 30 })).angle).toBe(30);
  });
});

describe("VIS-122 — Blindsight, Tremorsense and Truesight perceive all round within their range, out of combat too", () => {
  const behind = token({ cx: 0, cy: -2 });   // 10 ft straight behind an observer at (0, 0) facing down

  it("with no such sense, a creature behind is outside the cone", () => {
    expect(outsideCone(token(), behind)).toBe(true);
  });

  for ( const [mode, name] of [["blindsight", "Blindsight"], ["feelTremor", "Tremorsense"], ["seeAll", "Truesight"]] ) {
    it(`${name}: within its range, a creature behind is not outside the cone; beyond its range it is`, () => {
      expect(outsideCone(token({ modes: { [mode]: { enabled: true, range: 15 } } }), behind)).toBe(false);
      expect(outsideCone(token({ modes: { [mode]: { enabled: true, range: 5 } } }), behind)).toBe(true);
    });
  }

  it("a sense switched off on the token does not count", () => {
    expect(outsideCone(token({ modes: { blindsight: { enabled: false, range: 30 } } }), behind)).toBe(true);
  });

  it("Darkvision is not one of them", () => {
    expect(outsideCone(token({ modes: { basicSight: { enabled: true, range: 60 } } }), behind)).toBe(true);
  });
});

describe("VIS-123 — a target counts as inside the cone when its centre or one of its four corners is", () => {
  // Observer at (0, 0), facing down, 120°: half-angle 60° from straight down.
  it("a large target whose centre is outside but one corner inside counts as inside", () => {
    // 3 × 3 squares from (150, 0): centre (300, 150) at 68° from down, corner (150, 300) at 22°.
    const large = { ...token({ size: 3 }), _source: { x: 150, y: 0, width: 3, height: 3, elevation: 0 } };
    expect(outsideCone(token(), large)).toBe(false);
  });

  it("a target with its centre and its four corners outside counts as outside", () => {
    const side = { ...token(), _source: { x: 300, y: 0, width: 1, height: 1, elevation: 0 } };
    expect(outsideCone(token(), side)).toBe(true);
  });

  it("a target whose centre is inside counts as inside", () => {
    expect(outsideCone(token(), token({ cx: 0, cy: 3 }))).toBe(false);
  });
});
