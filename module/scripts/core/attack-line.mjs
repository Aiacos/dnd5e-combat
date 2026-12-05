/**
 * #33 (suite) : la ligne de visée tracée de l'attaquant à sa cible pendant le ciblage — découpée en tronçons colorés. Pur.
 *  - « clear » (vert) : la partie dégagée ;
 *  - « cover » (orange) : à partir de l'obstacle qui donne un abri partiel ou supérieur ;
 *  - « blocked » (rouge) : à partir de l'obstacle qui donne un abri total, ou au-delà de la portée (inatteignable) ;
 *  - « unseen » (bleu) : la partie dégagée quand l'attaquant ne voit pas sa cible (invisible, cachée, dans le noir).
 * Les positions sont des fractions de la ligne (0 : l'attaquant, 1 : la cible).
 */

const RANK = { clear: 0, unseen: 0, cover: 1, blocked: 2 };

/**
 * @param {object} state
 * @param {"none"|"half"|"threeQuarters"|"total"} state.degree   L'abri de la cible (aperçu).
 * @param {number|null} [state.obstacleAt]  Où la ligne rencontre ce qui donne l'abri (0–1) ; absent : au milieu.
 * @param {number|null} [state.rangeEnd]    Où finit la portée (0–1) ; null : la cible est à portée.
 * @param {boolean} [state.unreachable]     Toute la ligne est inatteignable (l'approche n'arrive pas).
 * @param {boolean} [state.unseen]          L'attaquant ne voit pas la cible.
 * @returns {Array<{from: number, to: number, kind: "clear"|"unseen"|"cover"|"blocked"}>}
 */
export function attackLineSegments({ degree="none", obstacleAt=null, rangeEnd=null, unreachable=false, unseen=false }) {
  const base = unseen ? "unseen" : "clear";
  if ( unreachable ) return [{ from: 0, to: 1, kind: "blocked" }];
  const clamp = t => Math.min(1, Math.max(0, t));
  const marks = [];
  if ( degree !== "none" ) marks.push({ at: clamp(obstacleAt ?? 0.5), kind: (degree === "total") ? "blocked" : "cover" });
  if ( Number.isFinite(rangeEnd) && (rangeEnd < 1) ) marks.push({ at: clamp(rangeEnd), kind: "blocked" });
  const cuts = [...new Set([0, ...marks.map(m => m.at), 1])].sort((a, b) => a - b);
  const segments = [];
  for ( let i = 0; i < cuts.length - 1; i++ ) {
    const from = cuts[i], to = cuts[i + 1];
    if ( to - from < 1e-9 ) continue;
    let kind = base;
    for ( const m of marks ) if ( (m.at <= from + 1e-9) && (RANK[m.kind] > RANK[kind]) ) kind = m.kind;
    const last = segments.at(-1);
    if ( last?.kind === kind ) last.to = to;
    else segments.push({ from, to, kind });
  }
  return segments;
}

/**
 * Où le segment [a, b] entre dans un rectangle (fraction 0–1), ou null s'il ne le traverse pas (Liang–Barsky).
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @param {{x: number, y: number, width: number, height: number}} rect
 */
export function segmentEntry(a, b, rect) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  for ( const [p, q] of [[-dx, a.x - rect.x], [dx, rect.x + rect.width - a.x], [-dy, a.y - rect.y], [dy, rect.y + rect.height - a.y]] ) {
    if ( p === 0 ) { if ( q < 0 ) return null; continue; }
    const r = q / p;
    if ( p < 0 ) { if ( r > t1 ) return null; if ( r > t0 ) t0 = r; }
    else { if ( r < t0 ) return null; if ( r < t1 ) t1 = r; }
  }
  return (t1 - t0 > 1e-9) ? t0 : null;
}

/**
 * How far a curved line bows away from its straight axis, at its middle (the sagitta), in the units of the points. A gentle arc:
 * a share of the length, capped by the grid so a long shot does not balloon. `slot` (0, 1, 2…) widens the arc for a further line
 * sharing both ends, so they fan out instead of overlapping.
 * @param {number} length   Length of the straight axis.
 * @param {number} size     Grid square size.
 * @param {number} [slot]
 */
export function lineSagitta(length, size, slot=0) {
  if ( !(length > 0) ) return 0;
  return Math.min(length * 0.09, size * 0.8) * (1 + (0.6 * Math.max(0, slot)));
}

/**
 * The point at fraction `t` (0: attacker, 1: target) of a line bowed by `sagitta` — a quadratic curve whose projection on the
 * straight axis stays `t`, so a fraction found on the axis (an obstacle, the end of the range) is the same fraction on the curve.
 * Every line bows to the same side of its own direction (its left): lines converging on one target arrive as a pinwheel and do not
 * cross each other near it. `sagitta` 0: the straight line.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} t
 * @param {number} [sagitta]
 */
export function linePoint(from, to, t, sagitta=0) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const x = from.x + (dx * t), y = from.y + (dy * t);
  const length = Math.hypot(dx, dy);
  if ( !sagitta || (length < 1e-6) ) return { x, y };
  const bow = 4 * sagitta * t * (1 - t);
  return { x: x + ((dy / length) * bow), y: y - ((dx / length) * bow) };
}

/**
 * The coloured segments cut into short pieces of at most `step` (a fraction of the line), each keeping its kind: what the pulse
 * animates, one opacity per piece.
 * @param {Array<{from: number, to: number, kind: string}>} segments
 * @param {number} step
 */
export function linePieces(segments, step) {
  const pieces = [];
  for ( const s of segments ) {
    const n = Math.max(1, Math.ceil(((s.to - s.from) / step) - 1e-9));
    for ( let i = 0; i < n; i++ ) {
      pieces.push({ from: s.from + (((s.to - s.from) * i) / n), to: s.from + (((s.to - s.from) * (i + 1)) / n), kind: s.kind });
    }
  }
  return pieces;
}

/**
 * The opacity of a piece of a pulsing line: a soft crest travelling from the attacker to the target. `phase` counts wavelengths —
 * the place along the line minus the time elapsed — so the crest moves towards larger places.
 * @param {number} phase
 * @param {number} [low]   Opacity between two crests.
 */
export function pulseAlpha(phase, low=0.3) {
  const crest = 0.5 + (0.5 * Math.cos(2 * Math.PI * phase));
  return low + ((1 - low) * crest * crest);
}
