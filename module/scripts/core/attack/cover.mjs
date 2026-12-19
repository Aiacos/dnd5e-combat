/**
 * L'abri (SPEC §14.1, P1 b ; règles 2024 et méthode du DMG sur quadrillage) : depuis un coin de
 * l'espace de l'attaquant — le meilleur pour lui —, tracer une ligne vers chacun des quatre coins
 * de l'espace de la cible. Aucune ligne bloquée : pas d'abri ; une ou deux : abri partiel (+2 CA) ;
 * trois : abri supérieur (+5) ; quatre : abri total (intouchable). Une créature interposée
 * ne donne jamais plus qu'un abri partiel (2024), qu'elle soit alliée ou ennemie de la cible.
 *
 * Géométrie en pixels ; ce qui bloque une ligne (murs, surfaces) est un prédicat fourni par
 * l'adaptateur. Les coins sont rentrés d'un peu (`inset`) : une ligne qui longe exactement un mur
 * ou frôle le coin d'une créature ne compte pas. Un coin que le mur sépare du centre de sa créature (case coupée par un mur de
 * grotte) est ramené devant le mur (§239). Fonctions pures, aucune dépendance à Foundry.
 */

/** Tailles dont le corps, même mort, reste un obstacle (demande de l'utilisateur 2026-09-26). */
const CORPSE_COVER_SIZES = Object.freeze(["lg", "huge", "grg"]);

/** Creature sizes, smallest first (dnd5e keys); an unknown size counts as Medium. */
const BODY_SIZES = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);
const sizeRank = size => BODY_SIZES.indexOf(BODY_SIZES.includes(size) ? size : "med");

/**
 * Le corps d'une créature interposée donne-t-il l'abri ? Vivante, toujours ; morte, seulement si elle est Grande ou plus
 * (un cadavre de taille moyenne ou moins, couché au sol, ne couvre pas).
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

/** Les degrés d'abri et leur bonus à la CA ; `null` = intouchable. */
export const COVER = Object.freeze({
  none: { bonus: 0 },
  half: { bonus: 2 },
  threeQuarters: { bonus: 5 },
  total: { bonus: null }
});

const DEGREES = ["none", "half", "half", "threeQuarters", "total"];

/** §172 : le plus fort de deux degrés d'abri. */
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

/** Le rectangle rentré de `inset` de chaque côté (jamais au-delà de son centre). */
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

/** Le segment [a, b] traverse-t-il l'INTÉRIEUR du rectangle ? (Liang–Barsky ; longer un bord ne compte pas) */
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
 * §239 : les coins (rentrés) d'un espace, chacun ramené par `clip` vers le centre quand un mur les sépare. Sur une carte dont les murs
 * ne suivent pas la grille (une grotte), le coin d'une case peut tomber derrière le mur : la ligne qui y mène serait bloquée quel que
 * soit l'attaquant, et la créature collée au mur aurait un demi-abri contre tout le monde (issue #14).
 */
function clipped(rect, inset, clip) {
  const points = corners(shrink(rect, inset));
  if ( !clip ) return points;
  const centre = { x: rect.x + (rect.width / 2), y: rect.y + (rect.height / 2) };
  return points.map(p => clip(centre, p) ?? p);
}

/**
 * Le point de `centre` vers `corner` arrêté à `margin` avant l'obstacle `hit` (null : rien entre les deux, le coin reste).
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

/** §476 : les choix « grille » d'un mur (configuration du mur, section « DAS · Grille »). */
export const GRATE_MODES = Object.freeze(["auto", "grate", "solid"]);

/**
 * §476 (retour de Fanarie, 2026-11-18) : ce mur qui arrête le déplacement est-il une grille (§468) ?
 *  - le choix du mur l'emporte : « grate » (grille), « solid » (mur plein) ;
 *  - sinon (« auto ») : le réglage de monde `grateWalls` — tout mur qui ne bloque pas la vue est une grille, sauf un mur posé par
 *    un sort (Mur de force : drapeau `zone`) ou marqué éthéré (§225), qui reste plein.
 * Une fenêtre (vue « proximité ») ou un mur de terrain (vue « limitée ») bloquent la vue : jamais grille d'office.
 * @param {{mode?: string, auto?: boolean, blocksSight?: boolean, spellWall?: boolean}} wall
 * @returns {boolean}
 */
export function grateOf({ mode="auto", auto=false, blocksSight=true, spellWall=false }={}) {
  if ( mode === "grate" ) return true;
  if ( mode === "solid" ) return false;
  return !!auto && !blocksSight && !spellWall;
}

/**
 * §518 (Discord, SpitFire, 2026-11-22) : l'abri d'une attaque passée outre un refus (« attaquer quand même »). Un abri total vaut d'ordinaire
 * un échec d'office (CA `null`, core/attack/attack.mjs) : forcée, l'attaque aurait été lancée pour rien, sans dégâts. Le refus forcé va jusqu'au
 * bout : l'obstacle protège encore, au plus fort des abris qui laissent attaquer — trois quarts (+5). Les autres degrés ne changent pas.
 * @param {{degree: string, bonus: number|null}|null} cover
 * @returns {object|null}
 */
export function forcedCover(cover) {
  if ( cover?.degree !== "total" ) return cover ?? null;
  return { ...cover, degree: "threeQuarters", bonus: COVER.threeQuarters.bonus, forced: true };
}

/**
 * §518 (Discord, SpitFire, 2026-11-22 : Restored Keep de Baileywiki) : une fenêtre est-elle ouverte pour CET attaquant ? Une fenêtre
 * Foundry arrête le déplacement et laisse passer la vue de qui est près d'elle (vue « proximité », seuil : `canvas/layers/walls.mjs:474`,
 * `Edge#applyThreshold`). Quand la vue de l'attaquant la traverse (seuil atteint), il tire par l'ouverture : elle ne coupe pas ses lignes
 * d'abri. Le choix du mur l'emporte (« grille », « mur plein » : une vitre fermée) ; un mur de sort ne s'ouvre jamais.
 * @param {{mode?: string, spellWall?: boolean, seenThrough?: boolean}} wall  `seenThrough` : seuil de vue atteint depuis l'attaquant.
 * @returns {boolean}
 */
export function windowOpen({ mode="auto", spellWall=false, seenThrough=false }={}) {
  if ( (mode === "grate") || (mode === "solid") || spellWall ) return false;
  return !!seenThrough;
}

/**
 * L'abri dont une cible bénéficie contre un attaquant.
 * @param {object} context
 * @param {Rect} context.attacker                     Espace de l'attaquant.
 * @param {Rect} context.target                       Espace de la cible.
 * @param {Array<Rect & {bottom?: number, top?: number}>} [context.bodies]  Espaces des autres créatures (ni l'attaquant, ni la cible).
 *                                                    With `bottom` / `top` (feet and head elevation), a body only blocks a line that
 *                                                    passes through that height slice (see `heights`).
 * @param {(a: {x,y}, b: {x,y}) => boolean|string} [context.blocked]  Un obstacle (mur, surface) coupe-t-il la ligne ? Une chaîne
 *                                                    (« wall », « surface ») dit lequel (#33 : sources de l'abri) ; `true` vaut « wall ».
 *                                                    « grate » (§468) : seulement une grille — jamais plus qu'un abri supérieur.
 * @param {number} [context.inset]                    Retrait des coins et des corps, en pixels.
 * @param {(centre: {x,y}, corner: {x,y}) => {x,y}} [context.clipAttacker]  §239 : ramène un coin de l'attaquant du côté des murs
 *                                                    où se trouve son centre (un coin dans la roche n'est pas son espace).
 * @param {(centre: {x,y}, corner: {x,y}) => {x,y}} [context.clipTarget]    §239 : de même pour la cible.
 * @param {{from: number, to: number}} [context.heights]  Elevation of every line at the attacker's end and at the target's end (their
 *                                                    eyes). Without it, bodies are judged in plan only.
 * @param {Rect[]} [context.targetSquares]            The target's grid squares (`spaceSquares`): the lines go to the corners of each
 *                                                    square in turn and the attacker keeps the square that leaves the least cover
 *                                                    (DMG 2024, "any one square the target occupies"). Without it, or with one
 *                                                    square, the corners of the whole target space.
 * @returns {{degree: "none"|"half"|"threeQuarters"|"total", bonus: number|null, blockedLines: number, byCreature: boolean,
 *            sources: string[]}}  `sources` : tout ce qui coupe les lignes du coin retenu (« wall », « surface », « creature »),
 *            même ce qui ne décide pas du degré.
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
      // §468 : une grille (barreaux, herse) coupe la ligne sans être un abri total — elle compte comme un mur pour le degré, plafonné
      // à l'abri supérieur ; sa source reste « wall ».
      if ( hit === "grate" ) { walls++; grates++; kinds.add("wall"); }
      else if ( hit ) { walls++; kinds.add((typeof hit === "string") ? hit : "wall"); }
      else if ( solids.some(r => bodyOnLine(a, b, r, heights)) ) creatures++;
    }
    let degree = DEGREES[walls];
    if ( (degree === "total") && grates ) degree = "threeQuarters";
    let byCreature = false;
    if ( (degree === "none") && creatures ) { degree = "half"; byCreature = true; }
    const rank = DEGREES.indexOf(degree);
    // #33 : une créature qui coupe aussi des lignes de ce coin est citée, même quand le mur décide du degré (les abris ne
    // s'additionnent pas : seul le plus fort compte).
    if ( creatures ) kinds.add("creature");
    // L'attaquant choisit le coin qui laisse le moins d'abri à sa cible.
    if ( !best || (rank < best.rank) ) best = { rank, degree, blockedLines: walls + (byCreature ? creatures : 0), byCreature, sources: [...kinds] };
    if ( best.rank === 0 ) break;
  }
  return { degree: best.degree, bonus: COVER[best.degree].bonus, blockedLines: best.blockedLines, byCreature: best.byCreature,
    sources: (best.degree === "none") ? [] : best.sources };
}
