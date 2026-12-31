/** §884: teleportations that are not their user's alone, or that act near their arrival — the pure part and the content's shape. */
import { describe, it, expect } from "vitest";
import { subtypeMatches, shapeBox, boxGap, areaWithin, ridersAmong, sharesSpaceWith, endsWithTurn } from "../module/scripts/core/movement/teleport-with.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";

const body = { left: 500, right: 600, top: 500, bottom: 600 };   // one square of 100 px
const grid = { reach: 5, cell: 5, perUnit: 20 };
const cube = (x, y, extra={}) => ({ type: "rectangle", x, y, width: 200, height: 200, ...extra });

describe("§884: who can be teleported", () => {
  it("a demon by its subtype, in English or in French", () => {
    for ( const s of ["Demon", "demon, shapechanger", "Démon", "démons"] ) expect(subtypeMatches("demon", s)).toBe(true);
    for ( const s of ["Devil", "Diable", "", null, "demonic cultist"] ) expect(subtypeMatches("demon", s)).toBe(false);
  });
  it("any creature when the text names no kind", () => { expect(subtypeMatches(null, null)).toBe(true); });
});

describe("§884: an area within 5 feet of the new space", () => {
  it("in contact, over the creature, or at its corner: accepted", () => {
    expect(areaWithin(cube(600, 500), body, grid)).toBe(true);
    expect(areaWithin(cube(450, 450), body, grid)).toBe(true);
    expect(areaWithin(cube(600, 600), body, grid)).toBe(true);
  });
  it("one empty square between them: too far", () => {
    expect(areaWithin(cube(700, 500), body, grid)).toBe(false);
    expect(areaWithin(cube(500, 200), body, grid)).toBe(false);
  });
  it("a scene in metres: 1.5 m is the space in contact", () => {
    const metres = { reach: 1.5, cell: 1.5, perUnit: 100 / 1.5 };
    expect(areaWithin(cube(600, 500), body, metres)).toBe(true);
    expect(areaWithin(cube(700, 500), body, metres)).toBe(false);
  });
  it("a longer reach counts its squares", () => { expect(areaWithin(cube(700, 500), body, { ...grid, reach: 10 })).toBe(true); });
  it("a turned rectangle is read by its bounding box, around its anchor; an unreadable shape is not judged", () => {
    const turned = shapeBox(cube(100, 100, { rotation: 90 }));
    expect(turned.right).toBeCloseTo(100);
    expect(turned.left).toBeCloseTo(-100);
    expect(turned.top).toBeCloseTo(100);
    expect(shapeBox(cube(100, 100, { anchorX: 0.5, anchorY: 0.5 }))).toMatchObject({ left: 0, right: 200, top: 0, bottom: 200 });
    expect(shapeBox({ type: "circle", x: 0, y: 0, radius: 50 })).toMatchObject({ left: -50, right: 50 });
    expect(areaWithin({ type: "polygon", points: [] }, body, grid)).toBe(true);
    expect(boxGap(shapeBox(cube(700, 500)), body)).toBe(100);
  });
});

describe("§884: a rider in the space of its steed", () => {
  const steed = { left: 0, right: 200, top: 0, bottom: 200 };
  it("overlapping, not beside", () => {
    expect(sharesSpaceWith({ left: 0, right: 100, top: 0, bottom: 100 }, steed)).toBe(true);
    expect(sharesSpaceWith({ left: 50, right: 150, top: 50, bottom: 150 }, steed)).toBe(true);
    expect(sharesSpaceWith({ left: 200, right: 300, top: 0, bottom: 100 }, steed)).toBe(false);
  });
  it("same squares, another height or another level: not on it", () => {
    const at = (feet, level="ground") => ({ left: 0, right: 100, top: 0, bottom: 100, feet, head: feet + 5, level });
    const tall = { ...steed, feet: 0, head: 10, level: "ground" };
    expect(sharesSpaceWith(at(0), tall)).toBe(true);
    expect(sharesSpaceWith(at(5), tall)).toBe(true);    // seated on it
    expect(sharesSpaceWith(at(10), tall)).toBe(false);  // flying right above
    expect(sharesSpaceWith(at(30), tall)).toBe(false);
    expect(sharesSpaceWith(at(-5), tall)).toBe(false);
    expect(sharesSpaceWith(at(0, "upstairs"), tall)).toBe(false);
  });
  it("the rider goes unasked; a Tiny creature in the same space only if it is said to ride", () => {
    const knight = { id: "knight", tiny: false }, squire = { id: "squire", tiny: false }, owl = { id: "owl", tiny: true };
    expect(ridersAmong([knight], 1)).toEqual({ taken: [knight], asked: [] });
    expect(ridersAmong([owl, knight], 1)).toEqual({ taken: [knight], asked: [] });
    expect(ridersAmong([owl], 1)).toEqual({ taken: [], asked: [owl] });
    expect(ridersAmong([knight, squire], 1)).toEqual({ taken: [], asked: [knight, squire] });
    expect(ridersAmong([], 1)).toEqual({ taken: [], asked: [] });
  });
});

describe("§884: until the end of its next turn", () => {
  const mark = { combat: "c", combatant: "s", round: 2, turn: 1, at: "end" };
  it("the turn it was placed on does not count; the next one of the same combatant does", () => {
    expect(endsWithTurn(mark, "c", { combatantId: "s", round: 2, turn: 1 })).toBe(false);
    expect(endsWithTurn(mark, "c", { combatantId: "x", round: 3, turn: 0 })).toBe(false);
    expect(endsWithTurn(mark, "c", { combatantId: "s", round: 3, turn: 1 })).toBe(true);
  });
  it("placed before its turn of the same round: that turn is the next one", () => {
    expect(endsWithTurn({ ...mark, turn: 0 }, "c", { combatantId: "s", round: 2, turn: 1 })).toBe(true);
  });
  it("another combat, or an area that ends at the start of a turn: not here", () => {
    expect(endsWithTurn(mark, "d", { combatantId: "s", round: 3, turn: 1 })).toBe(false);
    expect(endsWithTurn({ ...mark, at: undefined }, "c", { combatantId: "s", round: 3, turn: 1 })).toBe(false);
    expect(endsWithTurn(null, "c", { combatantId: "s", round: 3, turn: 1 })).toBe(false);
  });
});

describe("§884: the shape of the rules", () => {
  const A = "aaaaaaaaaaaaaaaa";
  const errors = teleport => validateEntry({ teleport: { activity: A, ...teleport } });
  it("mover, targets, an area near the arrival, a rider, a grappled creature: accepted", () => {
    for ( const ok of [{ mover: { within: 10, units: "ft" } }, { targets: { count: 1, within: 10, units: "ft" } }, { area: { near: 5, units: "ft" } },
      { passengers: { count: 1, rider: true } }, { passengers: { count: 1, grappled: true } }] ) expect(errors(ok)).toEqual([]);
  });
  it("incomplete or contradictory: refused", () => {
    for ( const bad of [{ mover: { within: 0, units: "ft" } }, { mover: { within: 10, units: "ft" }, passengers: { count: 1 } }, { targets: { count: 1 } },
      { area: { near: 5 } }, { passengers: { count: 1, rider: true, grappled: true } }, { passengers: { count: 1, rider: true, within: 5 } }] ) {
      expect(errors(bad).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
    expect(validateEntry({ zoneLasts: { seconds: 6, until: "nextTurnEnd" } })).toEqual([]);
    expect(validateEntry({ zoneLasts: { seconds: 6, until: "dawn" } }).length).toBe(1);
  });
  it("one identifier per mood of the fey spirit, each with its entry; the shared one keeps no entry", () => {
    const ids = Object.entries(SOURCE_IDENTIFIERS).filter(([k]) => k.endsWith(".phbaoiFeyStep000")).map(([, v]) => v);
    expect(ids.length).toBe(4);
    for ( const id of ids ) expect(CONTENT[id]?.magical, id).toBe(true);
    // The steeds, a spell and other features carry these two: nothing but « magical » is said for all of them.
    for ( const id of ["fey-step", "teleport"] ) expect(CONTENT[id]?.teleport, id).toBeUndefined();
  });
});
