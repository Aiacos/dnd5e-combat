import { describe, it, expect } from "vitest";
import { levelsCrossed, levelSpans } from "../module/scripts/core/movement/space.mjs";

// Issue #380 step 9a (model 1): the levels an area's band meets. Restored Keep's two floors, 20 ft each; a cellar open below.
const keep = [{ id: "cellar", bottom: -Infinity, top: 0 }, { id: "first", bottom: 0, top: 20 }, { id: "second", bottom: 20, top: 40 }];

describe("the levels an area's band meets (issue #380 step 9a)", () => {
  it("a flat table, one level: the area stays on it", () => {
    expect(levelsCrossed({ bottom: -20, top: 20 }, [{ id: "only", bottom: -Infinity, top: Infinity }])).toEqual(["only"]);
  });
  it("a band inside its own level's band: that level alone, as today", () => {
    expect(levelsCrossed({ bottom: 0, top: 5 }, keep)).toEqual(["first"]);
    expect(levelsCrossed({ bottom: 2.5, top: 17.5 }, keep)).toEqual(["first"]);
  });
  it("a band ending exactly at a level's floor or ceiling does not cross it: a touch is not a crossing", () => {
    expect(levelsCrossed({ bottom: 0, top: 20 }, keep)).toEqual(["first"]);
    expect(levelsCrossed({ bottom: 20, top: 25 }, keep)).toEqual(["second"]);
  });
  it("a Fireball centred on a balcony's edge, 22.5 ft up: both floors", () => {
    expect(levelsCrossed({ bottom: 2.5, top: 42.5 }, keep)).toEqual(["first", "second"]);
  });
  it("Spirit Guardians on the first floor's ground: the cellar below too", () => {
    expect(levelsCrossed({ bottom: -15, top: 20 }, keep)).toEqual(["cellar", "first"]);
  });
  it("an open band or no band: nothing to spread", () => {
    expect(levelsCrossed({ bottom: -Infinity, top: 10 }, keep)).toEqual([]);
    expect(levelsCrossed(null, keep)).toEqual([]);
  });
});

describe("where a ray runs in each level's band (issue #380 step 9a)", () => {
  it("a level ray meets only its own level's walls, over its whole length", () => {
    expect(levelSpans(2.5, 2.5, keep)).toEqual([{ id: "first", tMin: 0, tMax: 1 }]);
  });
  it("from a Fireball's centre 17.5 ft up to a caster's middle 22.5 ft up: the First Floor's walls for its first half, the Second's after", () => {
    expect(levelSpans(17.5, 22.5, keep)).toEqual([{ id: "first", tMin: 0, tMax: 0.5 }, { id: "second", tMin: 0.5, tMax: 1 }]);
  });
  it("a ray down into the cellar, then a ray whose height stays on a bound: both levels it separates", () => {
    expect(levelSpans(5, -5, keep)).toEqual([{ id: "cellar", tMin: 0.5, tMax: 1 }, { id: "first", tMin: 0, tMax: 0.5 }]);
    expect(levelSpans(20, 20, keep).map(s => s.id)).toEqual(["first", "second"]);
  });
});
