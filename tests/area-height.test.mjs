import { describe, it, expect } from "vitest";
import { labelShown, sphereColumn, coneColumn, markShown, MARK_KEYS } from "../module/scripts/core/areas/area-height.mjs";

// Issue #416: who sees an area's numbers and a token's mark, and the true shapes' columns. Heights in the scene's units.
// The rule's cone is as wide as it is far: full angle 2 × atan(1/2), computed here rather than copied.
const ANGLE = 2 * Math.atan(0.5) * (180 / Math.PI);

describe("area height labels — who sees one (issue #416)", () => {
  const area = { fromActivity: true, drawn: true, hidden: false, inSight: true };
  it("only areas placed from an activity, never the GM's own regions", () => {
    expect(labelShown(area, true)).toBe(true);
    expect(labelShown({ ...area, fromActivity: false }, true)).toBe(false);
    expect(labelShown({ ...area, fromActivity: false }, false)).toBe(false);
  });
  it("an area Foundry does not draw for this user gets no label", () => {
    expect(labelShown({ ...area, drawn: false }, false)).toBe(false);
    expect(labelShown({ ...area, drawn: false }, true)).toBe(false);
  });
  it("a player never gets a hidden area, nor one whose label point is out of sight; the GM does", () => {
    expect(labelShown({ ...area, hidden: true }, false)).toBe(false);
    expect(labelShown({ ...area, inSight: false }, false)).toBe(false);
    expect(labelShown({ ...area, hidden: true, inSight: false }, true)).toBe(true);
  });
});

// Step H3 (draft row AOE-H12): the column of the true ball or Cone at the pointer. Same units everywhere (pixels in the engine).
describe("area height labels — the column under the pointer (issue #416, step H3)", () => {
  const near = (column, bottom, top) => {
    expect(column.bottom).toBeCloseTo(bottom, 6);
    expect(column.top).toBeCloseTo(top, 6);
  };
  const BALL = { x: 0, y: 0, z: 0, radius: 100 };
  const CONE = { x: 0, y: 0, z: 0, rotation: 0, angle: ANGLE, length: 100 };

  it("a ball's column is full at its centre and shrinks towards its edge", () => {
    near(sphereColumn(BALL, { x: 0, y: 0 }), -100, 100);
    near(sphereColumn(BALL, { x: 60, y: 0 }), -80, 80);
    near(sphereColumn(BALL, { x: 0, y: -99 }), -Math.sqrt(199), Math.sqrt(199));
  });

  it("a ball's column is a single height on its rim and nothing outside it", () => {
    near(sphereColumn(BALL, { x: 100, y: 0 }), 0, 0);
    expect(sphereColumn(BALL, { x: 101, y: 0 })).toBeNull();
    expect(sphereColumn(BALL, { x: 80, y: 80 })).toBeNull();
  });

  it("near a Cone's point its column is thin; it widens with the opening", () => {
    near(coneColumn(CONE, { x: 1, y: 0 }), -0.5, 0.5);
    near(coneColumn(CONE, { x: 10, y: 0 }), -5, 5);
    near(coneColumn(CONE, { x: 80, y: 0 }), -40, 40);
    near(coneColumn(CONE, { x: 40, y: 10 }), -Math.sqrt(300), Math.sqrt(300));
  });

  it("towards its far end the Cone's round end cuts the column, down to nothing at its tip", () => {
    near(coneColumn(CONE, { x: 90, y: 0 }), -Math.sqrt(1900), Math.sqrt(1900));
    near(coneColumn(CONE, { x: 100, y: 0 }), 0, 0);
  });

  it("outside a Cone's drawing there is no column: behind its point, beside its opening, past its length", () => {
    expect(coneColumn(CONE, { x: -10, y: 0 })).toBeNull();
    expect(coneColumn(CONE, { x: 10, y: 10 })).toBeNull();
    expect(coneColumn(CONE, { x: 101, y: 0 })).toBeNull();
  });

  it("a Cone follows its rotation and its point's height", () => {
    near(coneColumn({ ...CONE, rotation: 90, z: 30 }, { x: 0, y: 50 }), 5, 55);
    expect(coneColumn({ ...CONE, rotation: 90 }, { x: 50, y: 0 })).toBeNull();
  });

});

// Step H2 (draft rows AOE-H14 to AOE-H16): which tokens get a mark, and that nothing about the marks tells of an unseen token.
describe("area height marks — who gets one (issue #416, step H2)", () => {
  const seen = { labelShown: true, hidden: false, visible: true };

  it("a token inside an area whose label the client gets is marked, for the GM and for a player who sees it", () => {
    expect(markShown(seen, true)).toBe(true);
    expect(markShown(seen, false)).toBe(true);
  });

  it("a player never gets a mark on a hidden token, nor on one it does not see; the GM does", () => {
    expect(markShown({ ...seen, hidden: true }, false)).toBe(false);
    expect(markShown({ ...seen, visible: false }, false)).toBe(false);
    expect(markShown({ ...seen, hidden: true, visible: false }, true)).toBe(true);
  });

  it("no mark at all in an area whose label the client does not get, even for the GM", () => {
    expect(markShown({ ...seen, labelShown: false }, true)).toBe(false);
    expect(markShown({ ...seen, labelShown: false }, false)).toBe(false);
  });

  it("the marks filtered for a player are the same whatever unseen tokens stand there: their count and places tell nothing", () => {
    const visible = [{ id: "a", hidden: false, visible: true }, { id: "b", hidden: false, visible: true }];
    const unseen = [{ id: "h", hidden: true, visible: true }, { id: "d", hidden: false, visible: false }];
    const marked = list => list.filter(t => markShown({ labelShown: true, ...t }, false)).map(t => t.id);
    expect(marked([...visible, ...unseen])).toEqual(marked(visible));
    expect(marked([unseen[0], visible[1], unseen[1], visible[0]])).toEqual(["b", "a"]);
  });

  it("each reason the area's tests give for not taking a token has its own text; a taken token gets none (plan 2)", () => {
    expect(Object.keys(MARK_KEYS).sort()).toEqual(["above", "below", "floor", "outsideBall", "outsideCone", "outsideEmanation", "outsideLine", "wall"]);
    expect(new Set(Object.values(MARK_KEYS)).size).toBe(8);
    expect(MARK_KEYS.reached).toBeUndefined();
  });
});
