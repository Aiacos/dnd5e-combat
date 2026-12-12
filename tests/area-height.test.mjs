import { describe, it, expect } from "vitest";
import { bandLine, sphereLine, coneLine, heightLabel, labelShown, sphereColumn, coneColumn, columnLine, markShown, MARK_KEYS } from "../module/scripts/core/areas/area-height.mjs";

// Issue #416, step H1 (draft rows AOE-H06 to AOE-H10): the text of an area's height label. Heights in the scene's units.
// The rule's cone is as wide as it is far: full angle 2 × atan(1/2), computed here rather than copied.
const ANGLE = 2 * Math.atan(0.5) * (180 / Math.PI);

describe("area height labels — the band (issue #416)", () => {
  it("a Cylinder's band gives its bottom and top (0 to 40 ft)", () => {
    expect(bandLine({ bottom: 0, top: 40 })).toEqual({ key: "Band", data: { bottom: 0, top: 40 } });
  });
  it("heights are counted from the floor of the level shown (a level based at 30 ft)", () => {
    expect(bandLine({ bottom: 30, top: 45 }, 30)).toEqual({ key: "Band", data: { bottom: 0, top: 15 } });
  });
  it("metres are kept as they are, rounded to the hundredth", () => {
    expect(bandLine({ bottom: 0, top: 4.5 })).toEqual({ key: "Band", data: { bottom: 0, top: 4.5 } });
    expect(bandLine({ bottom: 1 / 3, top: 2 })).toEqual({ key: "Band", data: { bottom: 0.33, top: 2 } });
  });
  it("an area with no height band says it has no height limit", () => {
    expect(bandLine({ bottom: -Infinity, top: Infinity })).toEqual({ key: "NoLimit", data: {} });
    expect(bandLine({ bottom: null, top: null })).toEqual({ key: "NoLimit", data: {} });
    expect(bandLine()).toEqual({ key: "NoLimit", data: {} });
  });
  it("a band open on one side gives the other end only", () => {
    expect(bandLine({ bottom: 10, top: Infinity })).toEqual({ key: "From", data: { bottom: 10 } });
    expect(bandLine({ bottom: -Infinity, top: 20 })).toEqual({ key: "UpTo", data: { top: 20 } });
  });
});

describe("area height labels — the true shapes (issue #416)", () => {
  it("a Sphere gives its bottom and top at its centre (Fireball centred at 0 ft: -20 to +20 ft)", () => {
    expect(sphereLine({ centre: 0, radius: 20 })).toEqual({ key: "Sphere", data: { bottom: -20, top: 20 } });
  });
  it("a Cone gives its point and the band at its far end (Burning Hands from the ground: 2.5 ft, -5 to +10 ft)", () => {
    expect(coneLine({ point: 2.5, length: 15, angle: ANGLE })).toEqual({ key: "Cone", data: { point: 2.5, bottom: -5, top: 10 } });
  });
  it("the true shape wins over the band; without one, the band is used", () => {
    const band = { bottom: -20, top: 20 };
    expect(heightLabel({ name: "Fireball", band, sphere: { centre: 0, radius: 20 } }).lines).toEqual([{ key: "Sphere", data: { bottom: -20, top: 20 } }]);
    expect(heightLabel({ name: "Moonbeam", band: { bottom: 0, top: 40 } }).lines).toEqual([{ key: "Band", data: { bottom: 0, top: 40 } }]);
    expect(heightLabel({ name: "Cone", band, cone: { point: 2.5, length: 0, angle: ANGLE } }).lines[0].key).toBe("Band");
  });
  it("the level's floor applies to the true shapes too", () => {
    expect(heightLabel({ name: "Fireball", sphere: { centre: 35, radius: 20 } }, 30).lines[0].data).toEqual({ bottom: -15, top: 25 });
  });
  it("a hidden area's label says so; the name is kept as given (empty when the player may not read it)", () => {
    const label = heightLabel({ name: "", band: { bottom: 0, top: 10 }, hidden: true });
    expect(label.name).toBe("");
    expect(label.lines.map(l => l.key)).toEqual(["Band", "Hidden"]);
  });
});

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

  it("the column's line is counted from the floor of the level shown, rounded to the hundredth", () => {
    expect(columnLine({ bottom: 25, top: 47.123 }, 30)).toEqual({ key: "Column", data: { bottom: -5, top: 17.12 } });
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

  it("each reason the area's tests can give has its own text, and \"reached\" speaks of the volume", () => {
    expect(Object.keys(MARK_KEYS).sort()).toEqual(["above", "below", "floor", "outsideBall", "outsideCone", "outsideEmanation", "outsideLine",
      "reached"]);
    expect(new Set(Object.values(MARK_KEYS)).size).toBe(8);
    expect(MARK_KEYS.reached).toBe("Marque.Atteint");
  });
});
