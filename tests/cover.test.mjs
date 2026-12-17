import { describe, it, expect } from "vitest";
import { coverBetween, segmentCrossesRect, segmentRectSpan, spanMeetsHeight, bodyOnLine, bodyLevelCounts, isBuriedBody, earthBetween, corners, shrink, spaceSquares, spacesOverlap, COVER } from "../module/scripts/core/attack/cover.mjs";

// Cases de 100 px. Attaquant en (0,0), cible deux cases à droite.
const cell = (i, j, w=1, h=1) => ({ x: j * 100, y: i * 100, width: w * 100, height: h * 100 });
const attacker = cell(0, 0);
const target = cell(0, 3);

/** Un mur vertical en x, entre y0 et y1 : bloque toute ligne qui le traverse. */
const wall = (x, y0, y1) => (a, b) => {
  if ( (a.x < x) === (b.x < x) ) return false;
  const t = (x - a.x) / (b.x - a.x);
  const y = a.y + t * (b.y - a.y);
  return (y >= y0) && (y <= y1);
};

describe("géométrie", () => {
  it("un segment traverse un rectangle, pas s'il l'effleure ou le manque", () => {
    const r = cell(0, 1);
    expect(segmentCrossesRect({ x: 50, y: 50 }, { x: 250, y: 50 }, r)).toBe(true);
    expect(segmentCrossesRect({ x: 50, y: 150 }, { x: 250, y: 150 }, r)).toBe(false);   // passe dessous
    expect(segmentCrossesRect({ x: 0, y: 100 }, { x: 200, y: 100 }, r)).toBe(false);     // longe le bord
    expect(segmentCrossesRect({ x: 100, y: 0 }, { x: 100, y: 100 }, r)).toBe(false);     // longe le bord
    expect(segmentCrossesRect({ x: 50, y: 50 }, { x: 80, y: 50 }, r)).toBe(false);       // s'arrête avant
  });

  it("coins et retrait", () => {
    expect(corners(cell(0, 0))).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }]);
    expect(shrink(cell(0, 0), 10)).toEqual({ x: 10, y: 10, width: 80, height: 80 });
    expect(shrink(cell(0, 0), 500).width).toBeGreaterThan(0);   // jamais au-delà du centre
  });
});

describe("abri (règle du DMG, 2024)", () => {
  it("à découvert : pas d'abri", () => {
    expect(coverBetween({ attacker, target })).toMatchObject({ degree: "none", bonus: 0, blockedLines: 0 });
  });

  it("un mur qui coupe toutes les lignes : abri total, intouchable", () => {
    const cover = coverBetween({ attacker, target, blocked: wall(200, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "total", bonus: null, blockedLines: 4 });
  });

  it("un muret qui ne coupe que les lignes basses : demi-abri depuis le meilleur coin", () => {
    // Mur en x=200 de y=40 à y=1000. Depuis le coin haut-droit (90,10) : seule la ligne vers (310,90)
    // le coupe (y=50 en x=200) ; depuis les coins du bas, tout est coupé. Le meilleur coin donne un demi-abri.
    const cover = coverBetween({ attacker, target, blocked: wall(200, 40, 1000), inset: 10 });
    expect(cover.degree).toBe("half");
    expect(cover.bonus).toBe(COVER.half.bonus);
  });

  it("trois lignes bloquées depuis le meilleur coin : abri de trois quarts", () => {
    // Tout est bloqué sauf une ligne, du coin haut de l'attaquant vers le coin haut-gauche de la cible.
    const blocked = (a, b) => !((a.y === 10) && (b.y === 10) && (b.x === 310));
    const cover = coverBetween({ attacker, target, blocked, inset: 10 });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, blockedLines: 3 });
  });

  it("l'attaquant choisit le coin qui laisse le moins d'abri", () => {
    // Bloque tout depuis les coins de gauche (x=10), rien depuis ceux de droite (x=90).
    const blocked = a => a.x === 10;
    expect(coverBetween({ attacker, target, blocked, inset: 10 }).degree).toBe("none");
  });

  it("une créature interposée donne un demi-abri, jamais plus", () => {
    // Un corps de deux cases de haut, entre les deux : toutes les lignes le traversent.
    const bodies = [cell(-1, 1, 1, 3)];
    const cover = coverBetween({ attacker, target, bodies, inset: 10 });
    expect(cover).toMatchObject({ degree: "half", bonus: 2, byCreature: true });
  });

  it("un mur et une créature : l'abri du mur prime, la créature ne l'aggrave pas", () => {
    const cover = coverBetween({ attacker, target, bodies: [cell(0, 1)], blocked: wall(250, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "total", byCreature: false });
  });

  it("une créature qui n'est pas entre les deux ne compte pas", () => {
    expect(coverBetween({ attacker, target, bodies: [cell(3, 3)], inset: 10 }).degree).toBe("none");
  });
});

import { bodyGivesCover } from "../module/scripts/core/attack/cover.mjs";

describe("un mort interposé", () => {
  it("ne couvre que s'il est Grand ou plus", () => {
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

/** Le point où [a, b] coupe le segment [p, q], ou null. */
function intersection(a, b, p, q) {
  const d = ((b.x - a.x) * (q.y - p.y)) - ((b.y - a.y) * (q.x - p.x));
  if ( Math.abs(d) < 1e-12 ) return null;
  const t = (((p.x - a.x) * (q.y - p.y)) - ((p.y - a.y) * (q.x - p.x))) / d;
  const u = (((p.x - a.x) * (b.y - a.y)) - ((p.y - a.y) * (b.x - a.x))) / d;
  return ((t >= 0) && (t <= 1) && (u >= 0) && (u <= 1)) ? { x: a.x + (t * (b.x - a.x)), y: a.y + (t * (b.y - a.y)) } : null;
}

describe("§239 : case coupée par un mur qui ne suit pas la grille (issue #14)", () => {
  // Une grotte : un mur en diagonale coupe le coin haut-droit de la case de la cible, (1, 4) = x 400–500, y 100–200.
  const p = { x: 440, y: 100 }, q = { x: 500, y: 160 };
  const blocked = (a, b) => !!intersection(a, b, p, q);
  const clip = (centre, corner) => pullBack(centre, corner, intersection(centre, corner, p, q), 10);
  const cave = cell(1, 4);
  const shooter = cell(4, 1);   // en diagonale, de l'autre côté de la salle

  it("sans ramener les coins, le coin dans la roche donne un demi-abri", () => {
    expect(coverBetween({ attacker: shooter, target: cave, blocked, inset: 10 }).degree).toBe("half");
  });

  it("le coin ramené devant le mur : pas d'abri contre un tireur dans la salle", () => {
    const cover = coverBetween({ attacker: shooter, target: cave, blocked, inset: 10, clipAttacker: clip, clipTarget: clip });
    expect(cover).toMatchObject({ degree: "none", bonus: 0 });
  });

  it("un vrai mur entre les deux donne toujours l'abri", () => {
    const between = wall(200, -1000, 1000);
    const clipWall = (centre, corner) => pullBack(centre, corner, between(centre, corner) ? { x: 200, y: centre.y } : null, 10);
    const cover = coverBetween({ attacker, target, blocked: between, inset: 10, clipAttacker: clipWall, clipTarget: clipWall });
    expect(cover.degree).toBe("total");
  });

  it("pullBack : arrêté avant l'obstacle, le coin intact sans obstacle", () => {
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, null, 10)).toEqual({ x: 100, y: 0 });
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 60, y: 0 }, 10)).toEqual({ x: 50, y: 0 });
    expect(pullBack({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 5, y: 0 }, 10)).toEqual({ x: 0, y: 0 });
  });
});

describe("§468 : une grille (barreaux, herse) n'est pas un abri total", () => {
  const grate = (x, y0, y1) => (a, b) => (wall(x, y0, y1)(a, b) ? "grate" : false);

  it("une grille qui coupe toutes les lignes : abri supérieur (+5), pas total", () => {
    const cover = coverBetween({ attacker, target, blocked: grate(200, -1000, 1000), inset: 10 });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, blockedLines: 4, byCreature: false, sources: ["wall"] });
  });

  it("une grille qui ne coupe que les lignes basses : demi-abri, comme un muret", () => {
    const cover = coverBetween({ attacker, target, blocked: grate(200, 40, 1000), inset: 10 });
    expect(cover.degree).toBe("half");
  });

  it("un mur plein derrière la grille : l'abri total revient", () => {
    const both = (a, b) => (wall(250, -1000, 1000)(a, b) ? "wall" : grate(200, -1000, 1000)(a, b));
    expect(coverBetween({ attacker, target, blocked: both, inset: 10 }).degree).toBe("total");
  });
});

import { grateOf, GRATE_MODES } from "../module/scripts/core/attack/cover.mjs";

describe("§476 : murs grilles d'office (réglage de monde) et choix du mur", () => {
  it("trois choix, « auto » d'abord", () => {
    expect(GRATE_MODES).toEqual(["auto", "grate", "solid"]);
  });

  it("réglage éteint : seul un mur choisi « grille » en est une", () => {
    expect(grateOf({ mode: "auto", auto: false, blocksSight: false })).toBe(false);
    expect(grateOf({ mode: "grate", auto: false, blocksSight: true })).toBe(true);
    expect(grateOf({})).toBe(false);
  });

  it("réglage allumé : un mur qui laisse voir est une grille, un mur qui bloque la vue (fenêtre, terrain, plein) non", () => {
    expect(grateOf({ mode: "auto", auto: true, blocksSight: false })).toBe(true);
    expect(grateOf({ mode: "auto", auto: true, blocksSight: true })).toBe(false);
  });

  it("réglage allumé : un mur posé par un sort (Mur de force) ou éthéré reste plein", () => {
    expect(grateOf({ mode: "auto", auto: true, blocksSight: false, spellWall: true })).toBe(false);
  });

  it("le choix « mur plein » l'emporte sur le réglage (une vitre)", () => {
    expect(grateOf({ mode: "solid", auto: true, blocksSight: false })).toBe(false);
  });

  it("un choix inconnu vaut « auto »", () => {
    expect(grateOf({ mode: "bizarre", auto: true, blocksSight: false })).toBe(true);
    expect(grateOf({ mode: "bizarre", auto: false, blocksSight: false })).toBe(false);
  });
});

import { windowOpen, forcedCover } from "../module/scripts/core/attack/cover.mjs";

describe("§518 : fenêtres (Discord, SpitFire) — ouvertes pour qui voit au travers ; attaque forcée malgré un abri total", () => {
  it("une fenêtre dont l'attaquant atteint le seuil de vue est ouverte", () => {
    expect(windowOpen({ seenThrough: true })).toBe(true);
    expect(windowOpen({ mode: "auto", seenThrough: true })).toBe(true);
  });

  it("au-delà du seuil, la fenêtre reste un mur", () => {
    expect(windowOpen({ seenThrough: false })).toBe(false);
    expect(windowOpen({})).toBe(false);
  });

  it("le choix du mur l'emporte (« mur plein » : une vitre fermée ; « grille » : jamais plus qu'un abri aux trois quarts)", () => {
    expect(windowOpen({ mode: "solid", seenThrough: true })).toBe(false);
    expect(windowOpen({ mode: "grate", seenThrough: true })).toBe(false);
  });

  it("un mur de sort ne s'ouvre jamais", () => {
    expect(windowOpen({ spellWall: true, seenThrough: true })).toBe(false);
  });

  it("une fenêtre ouverte ne coupe aucune ligne : aucun abri", () => {
    const attacker = { x: 0, y: 0, width: 100, height: 100 };
    const target = { x: 500, y: 0, width: 100, height: 100 };
    // La fenêtre entre les deux, ouverte pour l'attaquant : `blocked` ne la rend pas (adapter/attack/cover.mjs, `wallKindBetween`).
    expect(coverBetween({ attacker, target, blocked: () => false, inset: 10 }).degree).toBe("none");
  });

  it("forcée, un abri total devient trois quarts (+5) : l'attaque peut toucher", () => {
    const cover = forcedCover({ degree: "total", bonus: null, sources: ["wall"] });
    expect(cover).toMatchObject({ degree: "threeQuarters", bonus: 5, forced: true, sources: ["wall"] });
  });

  it("forcée, les autres abris ne changent pas", () => {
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
