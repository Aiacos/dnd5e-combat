/**
 * Cover (SPEC §14.1, P1 b; 2024 rules and the DMG grid method): from a corner of
 * the attacker's space — the best one for them —, draw a line to each of the four corners
 * of the target's space. No line blocked: no cover; one or two: half cover (+2 AC);
 * three: three-quarters cover (+5); four: total cover (untargetable). An interposed creature
 * never gives more than half cover (2024), whether it is an ally or an enemy of the target.
 *
 * Geometry in pixels; what blocks a line (walls, surfaces) is a predicate supplied by
 * the adapter. The corners are inset slightly (`inset`): a line that runs exactly along a wall
 * or grazes a creature's corner does not count. A corner that the wall separates from its creature's center (cell cut by a
 * cave wall) is brought back in front of the wall (§239). Pure functions, no dependency on Foundry.
 */

/** Sizes whose body, even dead, remains an obstacle (user request 2026-09-26). */
const CORPSE_COVER_SIZES = Object.freeze(["lg", "huge", "grg"]);

/** Creature sizes, smallest first (dnd5e keys); an unknown size counts as Medium. */
const BODY_SIZES = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);
const sizeRank = size => BODY_SIZES.indexOf(BODY_SIZES.includes(size) ? size : "med");

/**
 * Does the body of a creature in between give cover? Alive, always; dead, only if it is Large or larger
 * (a corpse of Medium size or smaller, lying on the ground, does not cover).
 * §626 (house rule, world setting `coverProne`, user's request 2026-12-04): with `proneRule`, a living creature lying Prone gives
 * cover only when it is larger than both the attacker and the target (user's choice, same day: larger than one is not enough).
 * @param {{dead: boolean, size?: string, prone?: boolean}} body
 * @param {{proneRule?: boolean, attackerSize?: string, targetSize?: string}} [between]
 */
export function bodyGivesCover({ dead, size, prone=false }, { proneRule=false, attackerSize, targetSize }={}) {
  if ( dead ) return CORPSE_COVER_SIZES.includes(size);
  if ( proneRule && prone ) return (sizeRank(size) > sizeRank(attackerSize)) && (sizeRank(size) > sizeRank(targetSize));
  return true;
}

/**
 * §587: may a body on `bodyLevel` stand between an attacker on `attackerLevel` and a target on `targetLevel` (V14 scene levels, ids)?
 * Yes when it stands on either of their levels, or when levels are not used (a missing id on any side). Which part of the line it
 * blocks is then a matter of height (`bodyOnLine`), not of which level the GM is looking at.
 * @param {string|null|undefined} bodyLevel
 * @param {string|null|undefined} attackerLevel
 * @param {string|null|undefined} targetLevel
 */
export function bodyLevelCounts(bodyLevel, attackerLevel, targetLevel) {
  if ( !bodyLevel || (!attackerLevel && !targetLevel) ) return true;
  return (bodyLevel === attackerLevel) || (bodyLevel === targetLevel);
}

/**
 * §589: is a creature buried in the ground? It must be burrowing (the `burrow` movement mode or the Burrowing status) and have its
 * head at or below the ground under it. Requiring the burrowing keeps a creature at the bottom of a pit (no floor drawn) out of it.
 * @param {{burrowing: boolean, top: number}} body  `top`: elevation of its head.
 * @param {number} ground                           Elevation of the ground under it.
 */
export function isBuriedBody({ burrowing=false, top }, ground) {
  return !!burrowing && Number.isFinite(top) && Number.isFinite(ground) && (top <= ground + 1e-6);
}

/**
 * §589: does the earth stand between two creatures? When exactly one of them is buried: total cover, no line of effect (RAW: a
 * creature underground is behind total cover). Both buried (a tunnel, or the same burrow): left to the walls and to the GM.
 * @param {boolean} aBuried
 * @param {boolean} bBuried
 */
export function earthBetween(aBuried, bBuried) {
  return !!aBuried !== !!bBuried;
}

/** The cover degrees and their bonus to AC; `null` = untargetable. */
export const COVER = Object.freeze({
  none: { bonus: 0 },
  half: { bonus: 2 },
  threeQuarters: { bonus: 5 },
  total: { bonus: null }
});

const DEGREES = ["none", "half", "half", "threeQuarters", "total"];

/** §172: the stronger of two cover degrees. */
export function strongerCover(a, b) {
  const rank = d => ["none", "half", "threeQuarters", "total"].indexOf(d);
  return rank(b) > rank(a) ? b : a;
}

/**
 * @typedef {object} Rect
 * @property {number} x  Coin haut-gauche.
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */

/** The rectangle inset by `inset` on each side (never beyond its center). */
export function shrink(rect, inset) {
  const dx = Math.min(inset, rect.width / 2 - 1e-6);
  const dy = Math.min(inset, rect.height / 2 - 1e-6);
  return { x: rect.x + dx, y: rect.y + dy, width: rect.width - 2 * dx, height: rect.height - 2 * dy };
}

/** Les quatre coins d'un rectangle. */
export function corners({ x, y, width, height }) {
  return [{ x, y }, { x: x + width, y }, { x, y: y + height }, { x: x + width, y: y + height }];
}

/**
 * The part of segment [a, b] inside the INTERIOR of the rectangle, as fractions `{t0, t1}` of the segment (Liang–Barsky); null when
 * it misses, runs along an edge or only grazes a corner.
 */
export function segmentRectSpan(a, b, rect) {
  const eps = 1e-6;
  const x0 = rect.x + eps, y0 = rect.y + eps, x1 = rect.x + rect.width - eps, y1 = rect.y + rect.height - eps;
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  for ( const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]] ) {
    if ( p === 0 ) { if ( q < 0 ) return null; continue; }
    const r = q / p;
    if ( p < 0 ) { if ( r > t1 ) return null; if ( r > t0 ) t0 = r; }
    else { if ( r < t0 ) return null; if ( r < t1 ) t1 = r; }
  }
  return (t1 - t0 > 1e-9) ? { t0, t1 } : null;
}

/**
 * Do two spaces overlap (interiors share some area; touching edges do not count)? A creature standing inside the target's (or the
 * attacker's) space — a swarm over a hero, two swarms overlapping — is not between them: it gives no cover (audit 2026-12-17).
 * @param {Rect} a
 * @param {Rect} b
 */
export function spacesOverlap(a, b) {
  const eps = 1;
  return (a.x < b.x + b.width - eps) && (b.x < a.x + a.width - eps) && (a.y < b.y + b.height - eps) && (b.y < a.y + a.height - eps);
}

/**
 * The grid squares of a space on a square grid, each `size` × `size` px (the last row or column cut to the space). DMG 2024, cover on
 * a grid: the lines go to every corner of ANY ONE square the target occupies — a Large target is judged square by square.
 * @param {Rect} rect
 * @param {number} sizeX
 * @param {number} [sizeY]
 * @returns {Rect[]}  One rectangle per square; the space itself when it holds one square or less.
 */
export function spaceSquares(rect, sizeX, sizeY=sizeX) {
  const cols = Math.ceil((rect.width / sizeX) - 1e-6);
  const rows = Math.ceil((rect.height / sizeY) - 1e-6);
  if ( !(sizeX > 0) || !(sizeY > 0) || ((cols <= 1) && (rows <= 1)) ) return [rect];
  const squares = [];
  for ( let j = 0; j < rows; j++ ) for ( let i = 0; i < cols; i++ ) {
    const x = rect.x + (i * sizeX);
    const y = rect.y + (j * sizeY);
    squares.push({ x, y, width: Math.min(sizeX, rect.x + rect.width - x), height: Math.min(sizeY, rect.y + rect.height - y) });
  }
  return squares;
}

/** Does the segment [a, b] cross the INTERIOR of the rectangle? (Liang–Barsky; running along an edge does not count) */
export function segmentCrossesRect(a, b, rect) {
  return segmentRectSpan(a, b, rect) !== null;
}

/**
 * Does the line, between fractions t0 and t1 of its length, pass through the height slice of a body? The line rises linearly from
 * `heights.from` (t = 0) to `heights.to` (t = 1); the body stands from `bottom` (its feet) to `top` (its head). Without heights on
 * either side the answer is yes (a flat, 2D judgement). Touching the slice exactly at its top or bottom does not count.
 * @param {number} t0
 * @param {number} t1
 * @param {{from: number, to: number}|null} heights
 * @param {{bottom?: number, top?: number}} body
 */
export function spanMeetsHeight(t0, t1, heights, body) {
  if ( !heights || !Number.isFinite(heights.from) || !Number.isFinite(heights.to) ) return true;
  if ( !Number.isFinite(body?.bottom) || !Number.isFinite(body?.top) ) return true;
  const h0 = heights.from + ((heights.to - heights.from) * t0);
  const h1 = heights.from + ((heights.to - heights.from) * t1);
  const eps = 1e-6;
  return (Math.max(h0, h1) > body.bottom + eps) && (Math.min(h0, h1) < body.top - eps);
}

/**
 * §586: does a body stand on the line from a to b, in plan AND in height? A body with no `bottom` / `top`, or a call without `heights`,
 * is judged in plan only.
 * @param {{x,y}} a
 * @param {{x,y}} b
 * @param {Rect & {bottom?: number, top?: number}} body
 * @param {{from: number, to: number}|null} [heights]  Elevation of the line at a and at b (attacker's and target's eyes).
 */
export function bodyOnLine(a, b, body, heights=null) {
  const span = segmentRectSpan(a, b, body);
  return !!span && spanMeetsHeight(span.t0, span.t1, heights, body);
}

/**
 * §239: the (inset) corners of a space, each brought back by `clip` toward the center when a wall separates them. On a map whose
 * walls do not follow the grid (a cave), a cell's corner can fall behind the wall: the line leading to it would be blocked whatever
 * the attacker, and the creature against the wall would have half cover against everyone (issue #14).
 */
function clipped(rect, inset, clip) {
  const points = corners(shrink(rect, inset));
  if ( !clip ) return points;
  const centre = { x: rect.x + (rect.width / 2), y: rect.y + (rect.height / 2) };
  return points.map(p => clip(centre, p) ?? p);
}

/**
 * The point from `centre` toward `corner` stopped `margin` before the obstacle `hit` (null: nothing between, the corner stays).
 * @param {{x,y}} centre
 * @param {{x,y}} corner
 * @param {{x,y}|null} hit
 * @param {number} margin
 */
export function pullBack(centre, corner, hit, margin) {
  if ( !hit ) return corner;
  const full = Math.hypot(corner.x - centre.x, corner.y - centre.y);
  if ( full < 1e-9 ) return corner;
  const k = Math.max(0, Math.hypot(hit.x - centre.x, hit.y - centre.y) - margin) / full;
  return { x: centre.x + ((corner.x - centre.x) * k), y: centre.y + ((corner.y - centre.y) * k) };
}

/**
 * §624: the cover conditions a creature may carry — dnd5e's three statuses and the engine's own "No cover" (`coverNone`, registered
 * in adapter/effects/conditions.mjs). A cover condition on the target replaces the calculation (walls, creatures, zones, earth).
 */
export const COVER_STATUS = Object.freeze({ none: "coverNone", half: "coverHalf", threeQuarters: "coverThreeQuarters", total: "coverTotal" });

/**
 * §624: the cover a set of statuses states, or null when none of them is a cover condition. dnd5e keeps the four in one exclusive group
 * when they are toggled by hand, but effects (a spell, an item) may still stack them: "No cover" wins, otherwise the highest.
 * @param {Iterable<string>|null|undefined} statuses
 * @returns {"none"|"half"|"threeQuarters"|"total"|null}
 */
export function statusCoverOf(statuses) {
  const has = new Set(statuses ?? []);
  if ( has.has(COVER_STATUS.none) ) return "none";
  return ["total", "threeQuarters", "half"].find(d => has.has(COVER_STATUS[d])) ?? null;
}

/**
 * F8: a cover that is a FLOOR (`coverFloor`: "you have at least Three-Quarters Cover"): the stronger of the calculated cover and the floor.
 * The floor is returned as a condition cover (`inAc`: dnd5e already put its bonus in the sheet AC); a calculated cover that beats it
 * (Total Cover behind a wall) is returned as it is.
 * @param {{degree: string}|null} calculated
 * @param {"half"|"threeQuarters"|"total"|null} floor
 * @param {number} [inAc]
 */
export function coverWithFloor(calculated, floor, inAc=0) {
  if ( !floor ) return calculated;
  if ( calculated && (strongerCover(calculated.degree, floor) !== floor) ) return calculated;
  return conditionCover(floor, inAc);
}

/**
 * §624: the cover object of a cover condition, in the shape of a calculated one, with `manual: true` and source "manual".
 * `inAc`: the part of it the sheet's AC already holds (dnd5e adds +2 / +5 to the AC of a creature carrying its Half / Three-Quarters
 * Cover status) — see `coverAcBonus`.
 * @param {"none"|"half"|"threeQuarters"|"total"} degree
 * @param {number} [inAc]
 */
export function conditionCover(degree, inAc=0) {
  return { degree, bonus: COVER[degree].bonus, byCreature: false, sources: ["manual"], zone: null, manual: true, inAc: Number(inAc) || 0 };
}

/**
 * §624: what a cover adds to the AC READ ON THE SHEET: its bonus, less what the sheet already counts (`inAc`, a cover condition). So a
 * hand-set Half Cover adds 0 (dnd5e has it), "No cover" or an ignored one (Sharpshooter) on a creature carrying a +2 status gives -2.
 * null: total cover (cannot be hit). No cover object: 0.
 * @param {{bonus: number|null, inAc?: number}|null|undefined} cover
 * @returns {number|null}
 */
export function coverAcBonus(cover) {
  if ( !cover ) return 0;
  if ( cover.bonus === null ) return null;
  return (Number(cover.bonus) || 0) - (Number(cover.inAc) || 0);
}

/** §476: a wall's "grate" choices (wall configuration, "DAS · Grille" section). */
export const GRATE_MODES = Object.freeze(["auto", "grate", "solid"]);

/**
 * §476 (feedback from Fanarie, 2026-11-18): is this wall that stops movement a grate (§468)?
 *  - the wall's choice wins: "grate", "solid" (solid wall);
 *  - otherwise ("auto"): the world setting `grateWalls` — any wall that does not block sight is a grate, except a wall placed by
 *    a spell (Wall of Force: `zone` flag) or marked ethereal (§225), which stays solid.
 * A window ("proximity" sight) or a terrain wall ("limited" sight) blocks sight: never a grate by default.
 * @param {{mode?: string, auto?: boolean, blocksSight?: boolean, spellWall?: boolean}} wall
 * @returns {boolean}
 */
export function grateOf({ mode="auto", auto=false, blocksSight=true, spellWall=false }={}) {
  if ( mode === "grate" ) return true;
  if ( mode === "solid" ) return false;
  return !!auto && !blocksSight && !spellWall;
}

/**
 * §518 (Discord, SpitFire, 2026-11-22): the cover of an attack made past a refusal ("attack anyway"). Total Cover
 * ordinarily means an automatic miss (AC `null`, core/attack/attack.mjs): forced, the attack would have been rolled for
 * nothing, without damage. The forced refusal goes all the way: the obstacle still protects, at the strongest of the covers
 * that allow an attack — three-quarters (+5). The other degrees do not change.
 * @param {{degree: string, bonus: number|null}|null} cover
 * @returns {object|null}
 */
export function forcedCover(cover) {
  if ( cover?.degree !== "total" ) return cover ?? null;
  return { ...cover, degree: "threeQuarters", bonus: COVER.threeQuarters.bonus, forced: true };
}

/**
 * §518 (Discord, SpitFire, 2026-11-22: Baileywiki's Restored Keep): is a window open for THIS attacker? A Foundry window
 * stops movement and lets the sight of whoever is near it through ("proximity" sight, threshold: `canvas/layers/walls.mjs:474`,
 * `Edge#applyThreshold`). When the attacker's sight passes through it (threshold reached), they shoot through the opening: it
 * does not cut their cover lines. The wall's choice wins ("grate", "solid wall": a closed pane); a spell wall never opens.
 * @param {{mode?: string, spellWall?: boolean, seenThrough?: boolean}} wall  `seenThrough`: sight threshold reached from
 *                                                                            the attacker.
 * @returns {boolean}
 */
export function windowOpen({ mode="auto", spellWall=false, seenThrough=false }={}) {
  if ( (mode === "grate") || (mode === "solid") || spellWall ) return false;
  return !!seenThrough;
}

/**
 * The Cover a target gets against an attacker.
 * @param {object} context
 * @param {Rect} context.attacker                     The attacker's space.
 * @param {Rect} context.target                       The target's space.
 * @param {Array<Rect & {bottom?: number, top?: number}>} [context.bodies]  Spaces of the other creatures
 *                                                    (neither the attacker nor the target).
 *                                                    With `bottom` / `top` (feet and head elevation), a body only blocks a line
 *                                                    that passes through that height slice (see `heights`).
 * @param {(a: {x,y}, b: {x,y}) => boolean|string} [context.blocked]  Does an obstacle (wall, surface) cut the line? A string
 *                                                    ("wall", "surface") says which (#33: sources of Cover); `true` is "wall".
 *                                                    "grate" (§468): a grate only — never more than Three-Quarters Cover.
 * @param {number} [context.inset]                    Inset of the corners and bodies, in pixels.
 * @param {(centre: {x,y}, corner: {x,y}) => {x,y}} [context.clipAttacker]  §239: brings a corner of the attacker back to the
 *                                                    side of the walls where its centre is (a corner in the rock is not its space).
 * @param {(centre: {x,y}, corner: {x,y}) => {x,y}} [context.clipTarget]    §239: likewise for the target.
 * @param {{from: number, to: number}} [context.heights]  Elevation of every line at the attacker's end and at the target's end
 *                                                    (their eyes). Without it, bodies are judged in plan only.
 * @param {Rect[]} [context.targetSquares]            The target's grid squares (`spaceSquares`): the lines go to the corners
 *                                                    of each square in turn and the attacker keeps the square that leaves the
 *                                                    least cover (DMG 2024, "any one square the target occupies"). Without it,
 *                                                    or with one square, the corners of the whole target space.
 * @returns {{degree: "none"|"half"|"threeQuarters"|"total", bonus: number|null, blockedLines: number, byCreature: boolean,
 *            sources: string[]}}  `sources`: everything that cuts the lines of the chosen corner ("wall", "surface", "creature"),
 *            even what does not decide the degree.
 */
export function coverBetween({ attacker, target, bodies=[], blocked=() => false, inset=0, clipAttacker=null, clipTarget=null, heights=null,
  targetSquares=null }) {
  if ( Array.isArray(targetSquares) && (targetSquares.length > 1) ) {
    const rank = c => ["none", "half", "threeQuarters", "total"].indexOf(c.degree);
    return targetSquares
      .map(square => coverBetween({ attacker, target: square, bodies, blocked, inset, clipAttacker, clipTarget, heights }))
      .reduce((best, c) => ((rank(c) < rank(best)) || ((rank(c) === rank(best)) && (c.blockedLines < best.blockedLines)) ? c : best));
  }
  const from = clipped(attacker, inset, clipAttacker);
  const to = clipped(target, inset, clipTarget);
  // A body keeps its height slice (`bottom`, `top`) once shrunk in plan.
  const solids = bodies.map(r => ({ ...r, ...shrink(r, inset) }));
  let best = null;
  for ( const a of from ) {
    let walls = 0;
    let grates = 0;
    let creatures = 0;
    const kinds = new Set();
    for ( const b of to ) {
      const hit = blocked(a, b);
      // §468: a grate (bars, portcullis) cuts the line without being total cover — it counts as a wall for the degree, capped
      // at three-quarters cover; its source stays "wall".
      if ( hit === "grate" ) { walls++; grates++; kinds.add("wall"); }
      else if ( hit ) { walls++; kinds.add((typeof hit === "string") ? hit : "wall"); }
      else if ( solids.some(r => bodyOnLine(a, b, r, heights)) ) creatures++;
    }
    let degree = DEGREES[walls];
    if ( (degree === "total") && grates ) degree = "threeQuarters";
    let byCreature = false;
    if ( (degree === "none") && creatures ) { degree = "half"; byCreature = true; }
    const rank = DEGREES.indexOf(degree);
    // #33: a creature that also cuts lines from this corner is cited, even when the wall decides the degree (covers do not
    // add up: only the strongest counts).
    if ( creatures ) kinds.add("creature");
    // The attacker chooses the corner that leaves the least cover to its target.
    if ( !best || (rank < best.rank) ) best = { rank, degree, blockedLines: walls + (byCreature ? creatures : 0), byCreature, sources: [...kinds] };
    if ( best.rank === 0 ) break;
  }
  return { degree: best.degree, bonus: COVER[best.degree].bonus, blockedLines: best.blockedLines, byCreature: best.byCreature,
    sources: (best.degree === "none") ? [] : best.sources };
}
