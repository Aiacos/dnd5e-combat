import { describe, it, expect } from "vitest";
import { coverBetween, segmentCrossesRect, segmentRectSpan, spanMeetsHeight, bodyOnLine, bodyLevelCounts, isBuriedBody, earthBetween, corners, shrink, spaceSquares, spacesOverlap, COVER } from "../module/scripts/core/attack/cover.mjs";

// Cells of 100 px. Attacker at (0,0), target two cells to the right.
const cell = (i, j, w=1, h=1) => ({ x: j * 100, y: i * 100, width: w * 100, height: h * 100 });
const attacker = cell(0, 0);
const target = cell(0, 3);

/** A vertical wall at x, between y0 and y1: blocks every line that crosses it. */
const wall = (x, y0, y1) => (a, b) => {
  if ( (a.x < x) === (b.x < x) ) return false;
  const t = (x - a.x) / (b.x - a.x);
  const y = a.y + t * (b.y - a.y);
  return (y >= y0) && (y <= y1);
};

describe("geometry", () => {
  it("a segment crosses a rectangle, not if it grazes it or misses it", () => {
    const r = cell(0, 1);
    expect(segmentCrossesRect({ x: 50, y: 50 }, { x: 250, y: 50 }, r)).toBe(true);
    expect(segmentCrossesRect({ x: 50, y: 150 }, { x: 250, y: 150 }, r)).toBe(false);   // passes underneath
    expect(segmentCrossesRect({ x: 0, y: 100 }, { x: 200, y: 100 }, r)).toBe(false);     // runs along the edge
    expect(segmentCrossesRect({ x: 100, y: 0 }, { x: 100, y: 100 }, r)).toBe(false);     // runs along the edge
    expect(segmentCrossesRect({ x: 50, y: 50 }, { x: 80, y: 50 }, r)).toBe(false);       // stops before
  });

  it("corners and inset", () => {
    expect(corners(cell(0, 0))).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }]);
    expect(shrink(cell(0, 0), 10)).toEqual({ x: 10, y: 10, width: 80, height: 80 });
    expect(shrink(cell(0, 0), 500).width).toBeGreaterThan(0);   // never beyond the center
  });
});

describe("cover (DMG rule, 2024)", () => {
  it("in the open: no cover", () => {
    expect(coverBetween({ attacker, target })).toMatchObject({ degree: "none", bonus: 0, blockedLines: 0 });
  });

  it("a wall that cuts all lines: Total Cover, untouchable", () => {
    const cover = coverBetween({ attacker, target, blocked: wall(200, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "total", bonus: null, blockedLines: 4 });
  });

  it("a low wall that cuts only the low lines: Half Cover from the best corner", () => {
    // Wall at x=200 from y=40 to y=1000. From the top-right corner (90,10): only the line toward (310,90)
    // cuts it (y=50 at x=200); from the bottom corners, everything is cut. The best corner gives Half Cover.
    const cover = coverBetween({ attacker, target, blocked: wall(200, 40, 1000), inset: 10 });
    expect(cover.degree).toBe("half");
    expect(cover.bonus).toBe(COVER.half.bonus);
  });

  it("three lines blocked from the best corner: Three-Quarters Cover", () => {
    // Everything is blocked except one line, from the attacker's top corner toward the target's top-left corner.
    const blocked = (a, b) => !((a.y === 10) && (b.y === 10) && (b.x === 310));
    const cover = coverBetween({ attacker, target, blocked, inset: 10 });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, blockedLines: 3 });
  });

  it("the attacker picks the corner that leaves the least cover", () => {
    // Blocks everything from the left corners (x=10), nothing from the right ones (x=90).
    const blocked = a => a.x === 10;
    expect(coverBetween({ attacker, target, blocked, inset: 10 }).degree).toBe("none");
  });

  it("an interposed creature gives Half Cover, never more", () => {
    // A body two cells tall, between the two: all lines cross it.
    const bodies = [cell(-1, 1, 1, 3)];
    const cover = coverBetween({ attacker, target, bodies, inset: 10 });
    expect(cover).toMatchObject({ degree: "half", bonus: 2, byCreature: true });
  });

  it("a wall and a creature: the wall's cover takes precedence, the creature does not worsen it", () => {
    const cover = coverBetween({ attacker, target, bodies: [cell(0, 1)], blocked: wall(250, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "total", byCreature: false });
  });

  it("a creature that is not between the two does not count", () => {
    expect(coverBetween({ attacker, target, bodies: [cell(3, 3)], inset: 10 }).degree).toBe("none");
  });
});

import { bodyGivesCover } from "../module/scripts/core/attack/cover.mjs";

describe("a dead creature interposed", () => {
  it("covers only if it is Large or bigger", () => {
    expect(bodyGivesCover({ dead: false, size: "med" })).toBe(true);
    expect(bodyGivesCover({ dead: true, size: "med" })).toBe(false);
    expect(bodyGivesCover({ dead: true, size: "sm" })).toBe(false);
    expect(bodyGivesCover({ dead: true, size: "lg" })).toBe(true);
    expect(bodyGivesCover({ dead: true, size: "huge" })).toBe(true);
  });
});

describe("a Prone creature in between (§626, house rule)", () => {
  const med = { attackerSize: "med", targetSize: "med" };
  it("covers as usual while the rule is off", () => {
    expect(bodyGivesCover({ dead: false, size: "med", prone: true }, med)).toBe(true);
    expect(bodyGivesCover({ dead: false, size: "med", prone: true })).toBe(true);
  });
  it("gives no cover with the rule on, unless larger than both the attacker and the target", () => {
    const on = { proneRule: true, ...med };
    expect(bodyGivesCover({ dead: false, size: "med", prone: true }, on)).toBe(false);
    expect(bodyGivesCover({ dead: false, size: "sm", prone: true }, on)).toBe(false);
    expect(bodyGivesCover({ dead: false, size: "lg", prone: true }, on)).toBe(true);
    expect(bodyGivesCover({ dead: false, size: "med", prone: true }, { proneRule: true, attackerSize: "sm", targetSize: "lg" })).toBe(false);
    expect(bodyGivesCover({ dead: false, size: "med", prone: true }, { proneRule: true, attackerSize: "lg", targetSize: "sm" })).toBe(false);
    expect(bodyGivesCover({ dead: false, size: "lg", prone: true }, { proneRule: true, attackerSize: "sm", targetSize: "med" })).toBe(true);
    expect(bodyGivesCover({ dead: false, size: "med", prone: true }, { proneRule: true, attackerSize: "lg", targetSize: "lg" })).toBe(false);
  });
  it("leaves a standing creature and a corpse to their own rules", () => {
    const on = { proneRule: true, ...med };
    expect(bodyGivesCover({ dead: false, size: "med", prone: false }, on)).toBe(true);
    expect(bodyGivesCover({ dead: true, size: "med", prone: true }, on)).toBe(false);
    expect(bodyGivesCover({ dead: true, size: "lg", prone: true }, { proneRule: true, attackerSize: "huge", targetSize: "huge" })).toBe(true);
  });
  it("counts an unknown size as Medium", () => {
    expect(bodyGivesCover({ dead: false, prone: true }, { proneRule: true })).toBe(false);
    expect(bodyGivesCover({ dead: false, size: "lg", prone: true }, { proneRule: true })).toBe(true);
  });
});

import { pullBack } from "../module/scripts/core/attack/cover.mjs";

/** The point where [a, b] cuts the segment [p, q], or null. */
function intersection(a, b, p, q) {
  const d = ((b.x - a.x) * (q.y - p.y)) - ((b.y - a.y) * (q.x - p.x));
  if ( Math.abs(d) < 1e-12 ) return null;
  const t = (((p.x - a.x) * (q.y - p.y)) - ((p.y - a.y) * (q.x - p.x))) / d;
  const u = (((p.x - a.x) * (b.y - a.y)) - ((p.y - a.y) * (b.x - a.x))) / d;
  return ((t >= 0) && (t <= 1) && (u >= 0) && (u <= 1)) ? { x: a.x + (t * (b.x - a.x)), y: a.y + (t * (b.y - a.y)) } : null;
}

describe("§239: cell cut by a wall that does not follow the grid (issue #14)", () => {
  // A cave: a diagonal wall cuts the top-right corner of the target's cell, (1, 4) = x 400–500, y 100–200.
  const p = { x: 440, y: 100 }, q = { x: 500, y: 160 };
  const blocked = (a, b) => !!intersection(a, b, p, q);
  const clip = (centre, corner) => pullBack(centre, corner, intersection(centre, corner, p, q), 10);
  const cave = cell(1, 4);
  const shooter = cell(4, 1);   // diagonally, on the other side of the room

  it("without pulling the corners back, the corner inside the rock gives Half Cover", () => {
    expect(coverBetween({ attacker: shooter, target: cave, blocked, inset: 10 }).degree).toBe("half");
  });

  it("the corner pulled back in front of the wall: no cover against a shooter in the room", () => {
    const cover = coverBetween({ attacker: shooter, target: cave, blocked, inset: 10, clipAttacker: clip, clipTarget: clip });
    expect(cover).toMatchObject({ degree: "none", bonus: 0 });
  });

  it("a real wall between the two always gives cover", () => {
    const between = wall(200, -1000, 1000);
    const clipWall = (centre, corner) => pullBack(centre, corner, between(centre, corner) ? { x: 200, y: centre.y } : null, 10);
    const cover = coverBetween({ attacker, target, blocked: between, inset: 10, clipAttacker: clipWall, clipTarget: clipWall });
    expect(cover.degree).toBe("total");
  });

  it("pullBack: stopped before the obstacle, the corner intact without an obstacle", () => {
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, null, 10)).toEqual({ x: 100, y: 0 });
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 60, y: 0 }, 10)).toEqual({ x: 50, y: 0 });
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 5, y: 0 }, 10)).toEqual({ x: 0, y: 0 });
  });
});

describe("§468: a grate (bars, portcullis) is not Total Cover", () => {
  const grate = (x, y0, y1) => (a, b) => (wall(x, y0, y1)(a, b) ? "grate" : false);

  it("a grate that cuts all lines: Three-Quarters Cover (+5), not total", () => {
    const cover = coverBetween({ attacker, target, blocked: grate(200, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, blockedLines: 4, byCreature: false, sources: ["wall"] });
  });

  it("a grate that cuts only the low lines: Half Cover, like a low wall", () => {
    const cover = coverBetween({ attacker, target, blocked: grate(200, 40, 1000), inset: 10 });
    expect(cover.degree).toBe("half");
  });

  it("a solid wall behind the grate: Total Cover comes back", () => {
    const both = (a, b) => (wall(250, -1000, 1000)(a, b) ? "wall" : grate(200, -1000, 1000)(a, b));
    expect(coverBetween({ attacker, target, blocked: both, inset: 10 }).degree).toBe("total");
  });
});

import { grateOf, GRATE_MODES } from "../module/scripts/core/attack/cover.mjs";

describe("§476: walls that are grates by default (world setting) and wall choice", () => {
  it("three choices, \"auto\" first", () => {
    expect(GRATE_MODES).toEqual(["auto", "grate", "solid"]);
  });

  it("setting off: only a wall chosen \"grate\" is one", () => {
    expect(grateOf({ mode: "auto", auto: false, blocksSight: false })).toBe(false);
    expect(grateOf({ mode: "grate", auto: false, blocksSight: true })).toBe(true);
    expect(grateOf({})).toBe(false);
  });

  it("setting on: a wall that lets you see is a grate, a wall that blocks sight (window, terrain, solid) is not", () => {
    expect(grateOf({ mode: "auto", auto: true, blocksSight: false })).toBe(true);
    expect(grateOf({ mode: "auto", auto: true, blocksSight: true })).toBe(false);
  });

  it("setting on: a wall placed by a spell (Wall of Force) or ethereal stays solid", () => {
    expect(grateOf({ mode: "auto", auto: true, blocksSight: false, spellWall: true })).toBe(false);
  });

  it("the choice \"solid wall\" takes precedence over the setting (a glass pane)", () => {
    expect(grateOf({ mode: "solid", auto: true, blocksSight: false })).toBe(false);
  });

  it("an unknown choice is \"auto\"", () => {
    expect(grateOf({ mode: "bizarre", auto: true, blocksSight: false })).toBe(true);
    expect(grateOf({ mode: "bizarre", auto: false, blocksSight: false })).toBe(false);
  });
});

import { windowOpen, forcedCover } from "../module/scripts/core/attack/cover.mjs";

describe("§518: windows (Discord, SpitFire) — open for whoever sees through; forced attack despite Total Cover", () => {
  it("a window whose sight threshold the attacker reaches is open", () => {
    expect(windowOpen({ seenThrough: true })).toBe(true);
    expect(windowOpen({ mode: "auto", seenThrough: true })).toBe(true);
  });

  it("beyond the threshold, the window stays a wall", () => {
    expect(windowOpen({ seenThrough: false })).toBe(false);
    expect(windowOpen({})).toBe(false);
  });

  it("the wall's choice takes precedence (\"solid wall\": a closed pane; \"grate\": never more than Three-Quarters Cover)", () => {
    expect(windowOpen({ mode: "solid", seenThrough: true })).toBe(false);
    expect(windowOpen({ mode: "grate", seenThrough: true })).toBe(false);
  });

  it("a spell wall never opens", () => {
    expect(windowOpen({ spellWall: true, seenThrough: true })).toBe(false);
  });

  it("an open window cuts no line: no cover", () => {
    const attacker = { x: 0, y: 0, width: 100, height: 100 };
    const target = { x: 500, y: 0, width: 100, height: 100 };
    // The window between the two, open for the attacker: `blocked` does not return it (adapter/attack/cover.mjs,
    // `wallKindBetween`).
    expect(coverBetween({ attacker, target, blocked: () => false, inset: 10 }).degree).toBe("none");
  });

  it("forced, Total Cover becomes Three-Quarters (+5): the attack can hit", () => {
    const cover = forcedCover({ degree: "total", bonus: null, sources: ["wall"] });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, forced: true, sources: ["wall"] });
  });

  it("forced, the other covers do not change", () => {
    const half = { degree: "half", bonus: 2 };
    expect(forcedCover(half)).toBe(half);
    expect(forcedCover(null)).toBe(null);
    expect(forcedCover(undefined)).toBe(null);
  });
});

describe("cover by a creature: height slice of the body", () => {
  // Grid of 5 ft. Attacker and target standing on the ground (Medium, 5 ft tall): eyes at 2.5 ft.
  const ground = { from: 2.5, to: 2.5 };
  const body = (i, j, bottom, top) => ({ ...cell(i, j), bottom, top });

  it("segmentRectSpan: fractions of the segment inside the rectangle", () => {
    expect(segmentRectSpan({ x: 0, y: 50 }, { x: 400, y: 50 }, cell(0, 1))).toEqual({ t0: expect.closeTo(0.25, 5), t1: expect.closeTo(0.5, 5) });
    expect(segmentRectSpan({ x: 0, y: 150 }, { x: 400, y: 150 }, cell(0, 1))).toBeNull();
  });

  it("spanMeetsHeight: the line passes through, over or under the slice", () => {
    expect(spanMeetsHeight(0.25, 0.5, ground, { bottom: 0, top: 5 })).toBe(true);
    expect(spanMeetsHeight(0.25, 0.5, ground, { bottom: 60, top: 65 })).toBe(false);   // flying 60 ft above
    expect(spanMeetsHeight(0.25, 0.5, { from: 32.5, to: 32.5 }, { bottom: 0, top: 5 })).toBe(false);   // both fly over it
    expect(spanMeetsHeight(0.25, 0.5, ground, { bottom: 2.5, top: 7.5 })).toBe(false);  // touching the feet only does not count
    // Without heights, or a body without a slice: judged in plan.
    expect(spanMeetsHeight(0.25, 0.5, null, { bottom: 60, top: 65 })).toBe(true);
    expect(spanMeetsHeight(0.25, 0.5, ground, {})).toBe(true);
  });

  it("a rising line: low near the attacker, high near a flying target", () => {
    const rising = { from: 2.5, to: 12.5 };   // target 10 ft up, three cells away: 4.2 ft high entering cell 1, 7.5 ft entering cell 2
    expect(bodyOnLine({ x: 50, y: 50 }, { x: 350, y: 50 }, body(0, 1, 0, 5), rising)).toBe(true);    // next to the attacker
    expect(bodyOnLine({ x: 50, y: 50 }, { x: 350, y: 50 }, body(0, 2, 0, 5), rising)).toBe(false);   // further: the line is above
  });

  it("a creature on the ground between them: half cover, as before", () => {
    const cover = coverBetween({ attacker, target, bodies: [{ ...cell(-1, 1, 1, 3), bottom: 0, top: 5 }], inset: 10, heights: ground });
    expect(cover).toMatchObject({ degree: "half", byCreature: true, sources: ["creature"] });
  });

  it("a creature flying above the line gives no cover", () => {
    const cover = coverBetween({ attacker, target, bodies: [{ ...cell(-1, 1, 1, 3), bottom: 60, top: 65 }], inset: 10, heights: ground });
    expect(cover).toMatchObject({ degree: "none", byCreature: false, sources: [] });
  });

  it("a target flying over a creature on the ground: no cover from it", () => {
    const cover = coverBetween({ attacker, target, bodies: [{ ...cell(-1, 2, 1, 3), bottom: 0, top: 5 }], inset: 10,
      heights: { from: 2.5, to: 62.5 } });
    expect(cover.degree).toBe("none");
  });

  it("both flying at the same height behind a flying creature: half cover", () => {
    const cover = coverBetween({ attacker, target, bodies: [{ ...cell(-1, 1, 1, 3), bottom: 30, top: 35 }], inset: 10,
      heights: { from: 32.5, to: 32.5 } });
    expect(cover).toMatchObject({ degree: "half", byCreature: true });
  });

  it("without heights the judgement stays flat (older callers)", () => {
    const cover = coverBetween({ attacker, target, bodies: [{ ...cell(-1, 1, 1, 3), bottom: 60, top: 65 }], inset: 10 });
    expect(cover.degree).toBe("half");
  });
});

describe("cover by a creature: V14 levels (§587)", () => {
  it("a body counts on the attacker's or the target's level, never because of the level on screen", () => {
    expect(bodyLevelCounts("ground", "ground", "ground")).toBe(true);
    expect(bodyLevelCounts("upper", "ground", "ground")).toBe(false);
    expect(bodyLevelCounts("upper", "upper", "ground")).toBe(true);    // shooting down from the balcony: bodies up there count
    expect(bodyLevelCounts("ground", "upper", "ground")).toBe(true);   // and the ones down by the target
    expect(bodyLevelCounts("cellar", "upper", "ground")).toBe(false);
  });
  it("without levels, every body counts (scenes without V14 levels)", () => {
    expect(bodyLevelCounts(null, null, null)).toBe(true);
    expect(bodyLevelCounts(undefined, "ground", "ground")).toBe(true);
    expect(bodyLevelCounts("ground", null, undefined)).toBe(true);
  });
});

describe("a creature buried in the ground (§589)", () => {
  it("buried: burrowing, head at or below the ground", () => {
    expect(isBuriedBody({ burrowing: true, top: 0 }, 0)).toBe(true);      // Medium, feet 5 ft down
    expect(isBuriedBody({ burrowing: true, top: -5 }, 0)).toBe(true);
    expect(isBuriedBody({ burrowing: true, top: 2.5 }, 0)).toBe(false);   // head out of the ground
    expect(isBuriedBody({ burrowing: false, top: -5 }, 0)).toBe(false);   // at the bottom of a pit: not buried
    expect(isBuriedBody({ burrowing: true, top: 15 }, 20)).toBe(true);    // under an upper floor's ground
  });
  it("the earth stands between them when exactly one is buried", () => {
    expect(earthBetween(true, false)).toBe(true);
    expect(earthBetween(false, true)).toBe(true);
    expect(earthBetween(false, false)).toBe(false);
    expect(earthBetween(true, true)).toBe(false);
  });
});

describe("a Large target is judged square by square (DMG 2024, audit 2026-12-17)", () => {
  // The attacker two squares left and four down of a 2x2 target; a creature right under the target's bottom-right square.
  const shooter = cell(5, 0);
  const large = cell(0, 4, 2, 2);
  const under = cell(2, 5);
  const squares = spaceSquares(large, 100);

  it("cuts a space into its grid squares", () => {
    expect(squares).toEqual([cell(0, 4), cell(0, 5), cell(1, 4), cell(1, 5)]);
    expect(spaceSquares(cell(0, 0), 100)).toEqual([cell(0, 0)]);
    expect(spaceSquares({ x: 0, y: 0, width: 50, height: 50 }, 100)).toEqual([{ x: 0, y: 0, width: 50, height: 50 }]);
  });

  it("a creature hiding one corner of the whole space gives cover when the space is judged as one block", () => {
    expect(coverBetween({ attacker: shooter, target: large, bodies: [under], inset: 10 }).degree).toBe("half");
  });

  it("the attacker aims at the clearest square: no cover", () => {
    expect(coverBetween({ attacker: shooter, target: large, bodies: [under], inset: 10, targetSquares: squares })).toMatchObject({ degree: "none", bonus: 0 });
  });

  it("cover stays when every square is screened", () => {
    const wallAll = wall(300, -1000, 1000);
    expect(coverBetween({ attacker: shooter, target: large, blocked: wallAll, inset: 10, targetSquares: squares }).degree).toBe("total");
  });

  it("one square target: same result with or without its squares", () => {
    const body = cell(0, 1);
    expect(coverBetween({ attacker, target, bodies: [body], inset: 10, targetSquares: [target] }))
      .toEqual(coverBetween({ attacker, target, bodies: [body], inset: 10 }));
  });
});

describe("a creature sharing a space is not between (audit 2026-12-17)", () => {
  it("overlap, not touching", () => {
    expect(spacesOverlap(cell(0, 0, 2, 2), cell(1, 1))).toBe(true);
    expect(spacesOverlap(cell(0, 0, 2, 2), cell(0, 2))).toBe(false);   // edge to edge
    expect(spacesOverlap(cell(0, 0), cell(1, 1))).toBe(false);         // corner to corner
  });
});
