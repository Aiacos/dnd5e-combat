/**
 * Issue #416: the pure parts of the area heights display (ui/area-heights.mjs): the true shapes' columns at a point of the map, who sees
 * an area's numbers and a token's mark, the marks' texts, and the aim label (issue #380 step 7). The squares and their rounding:
 * core/areas/area-cells.mjs. Heights are shown counted from `base`, the floor of the level on screen, as Foundry shows token elevations.
 */

import { coneGapOf, lineGapOf } from "../movement/space.mjs";

/** Rounded to the hundredth, as the core rounds its measurement labels. */
const round = v => Math.round(v * 100) / 100;
const finite = v => Number.isFinite(v);

/**
 * The column of a true ball at a point of the map, `{ bottom, top }` (same units as the ball), or null outside its footprint.
 * @param {{x: number, y: number, z: number, radius: number}} ball  As `sphereOf` gives it (pixels).
 * @param {{x: number, y: number}} at
 */
export function sphereColumn(ball, at) {
  const d2 = ((at.x - ball.x) ** 2) + ((at.y - ball.y) ** 2);
  const room = (ball.radius ** 2) - d2;
  if ( room < 0 ) return null;
  const half = Math.sqrt(room);
  return { bottom: ball.z - half, top: ball.z + half };
}

/**
 * The column of a true Cone at a point of the map, `{ bottom, top }`, or null where the Cone reaches nothing. The Cone of
 * `withinCone` (core/movement/space.mjs): point at (x, y, z), level axis along `rotation`, full opening `angle`, round end at `length`.
 * Both the opening (s² + w² ≤ k²t²) and the length (t² + s² + w² ≤ length²) bound w, the height from the point, so the column is one
 * interval. A tilted Cone (issue #380, step 5) is still convex, so its column stays one interval (`tiltedColumn`).
 * @param {{x: number, y: number, z: number, rotation: number, angle: number, length: number}} cone  As `coneOf` gives it (pixels).
 * @param {{x: number, y: number}} at
 */
export function coneColumn(cone, at) {
  if ( cone.tilt ) return tiltedColumn(coneGapOf(cone), at, cone.z, cone.length);
  const r = (cone.rotation * Math.PI) / 180;
  const dx = at.x - cone.x, dy = at.y - cone.y;
  const t = (dx * Math.cos(r)) + (dy * Math.sin(r));
  const s = (dy * Math.cos(r)) - (dx * Math.sin(r));
  if ( t <= 0 ) return null;
  const k = Math.tan((cone.angle * Math.PI) / 360);
  const opening = (k * k * t * t) - (s * s);
  const reach = (cone.length ** 2) - (t * t) - (s * s);
  if ( (opening < 0) || (reach < 0) ) return null;
  const half = Math.sqrt(Math.min(opening, reach));
  return { bottom: cone.z - half, top: cone.z + half };
}

/**
 * Issue #380 step 5: a tilted Cone's column at a point — the heights where its gap (convex) is not above zero, found around its least
 * value between the point's height minus and plus the Cone's length. null where the Cone reaches nothing.
 */
function tiltedColumn(gap, at, z, length, steps=48) {
  const g = h => gap({ x: at.x, y: at.y, z: h });
  let lo = z - length, hi = z + length;
  for ( let i = 0; i < steps; i++ ) {
    const a = lo + ((hi - lo) / 3), b = hi - ((hi - lo) / 3);
    if ( g(a) <= g(b) ) hi = b; else lo = a;
  }
  const mid = (lo + hi) / 2;
  if ( g(mid) > 1e-3 ) return null;
  const edge = (inside, outside) => {
    for ( let i = 0; i < steps; i++ ) {
      const m = (inside + outside) / 2;
      if ( g(m) <= 0 ) inside = m; else outside = m;
    }
    return inside;
  };
  return { bottom: edge(mid, z - length), top: edge(mid, z + length) };
}

/**
 * Issue #380 step 8b: the column of an Emanation at a point of the map, or null past its reach: within `size` of its creature's space
 * (a box `x0..x1, y0..y1, z0..z1`), so as far above its head and below its feet as the point's flat distance to that space leaves.
 * @param {{x0: number, y0: number, x1: number, y1: number, z0: number, z1: number}} around
 * @param {number} size
 * @param {{x: number, y: number}} at
 */
export function emanationColumn(around, size, at) {
  const dx = Math.max(around.x0 - at.x, 0, at.x - around.x1);
  const dy = Math.max(around.y0 - at.y, 0, at.y - around.y1);
  const room = (size ** 2) - (dx ** 2) - (dy ** 2);
  if ( room < 0 ) return null;
  const half = Math.sqrt(room);
  return { bottom: around.z0 - half, top: around.z1 + half };
}

/** Issue #380 step 8b: a tilted Line's column at a point of the map (its box is convex: one interval), or null off it. */
export function lineColumn(line, at) {
  return tiltedColumn(lineGapOf(line), at, line.z, line.length + line.width);
}

/**
 * Which areas get a label on this client: only those placed from an activity (never the GM's own regions), drawn for this user, on the
 * level shown; a player also needs the label's point in sight (Foundry masks an area's drawing outside a player's vision), and never
 * gets a hidden one. Plain records, so the rule is testable without Foundry.
 * @param {{fromActivity: boolean, drawn: boolean, hidden: boolean, inSight: boolean}} area
 * @param {boolean} isGM
 */
export function labelShown({ fromActivity, drawn, hidden, inSight }, isGM) {
  if ( !fromActivity || !drawn ) return false;
  if ( isGM ) return true;
  return !hidden && inSight;
}

/**
 * Step H2: the mark text key for each reason `reachReason` gives (adapter/areas/area-reach.mjs) when the area does not take the token.
 * Plan 2 (issue #380): "reached" gets no mark — the square's numbers show the heights, and the aim frames who is taken.
 */
export const MARK_KEYS = Object.freeze({ above: "Marque.Dessus", below: "Marque.Dessous",
  outsideBall: "Marque.HorsBoule", outsideCone: "Marque.HorsCone", outsideLine: "Marque.HorsLigne",
  outsideEmanation: "Marque.HorsEmanation", floor: "Marque.Surface", wall: "Marque.Mur" });

/**
 * Step H2: which tokens get a mark on this client. Only in an area whose label this client already gets; a player never gets a
 * hidden token nor one it does not see, so neither a mark nor its absence, count or place tells of a token the player cannot see.
 * The GM gets every token. Plain records, testable without Foundry.
 * @param {{labelShown: boolean, hidden: boolean, visible: boolean}} token
 * @param {boolean} isGM
 */
export function markShown({ labelShown: inLabelledArea, hidden, visible }, isGM) {
  if ( !inLabelledArea ) return false;
  if ( isGM ) return true;
  return !hidden && visible;
}

/**
 * Issue #380 step 7 (AOE-V17): the text of the label under the mouse while an area is aimed. `name`: the token aimed at, already
 * filtered by the caller (null for bare ground or a token this user may not see named); `height`: the aimed height, in the scene's
 * units, shown counted from `base` like the height labels; `level`: the level's name, null when the scene has one; `tilt`: a Cone's
 * tilt in degrees, null for an area that does not tilt; `held`: the Cone is held at its steepest. Lines `{ key, data, text }`: `data`
 * holds heights to format, `text` plain values.
 */
export function aimLabel({ name=null, height=null, level=null, tilt=null, held=false }, base=0) {
  const lines = [];
  if ( finite(height) ) lines.push({ key: "Hauteur", data: { height: round(height - base) } });
  if ( level ) lines.push({ key: "Niveau", text: { level } });
  if ( finite(tilt) && (Math.round(tilt) !== 0) ) {
    const angle = Math.round(tilt);
    lines.push({ key: `${held ? "Tenu" : "Incline"}${angle > 0 ? "Haut" : "Bas"}`, text: { angle: Math.abs(angle) } });
  }
  return { name: name ?? "", lines };
}
