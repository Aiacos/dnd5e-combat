/**
 * §884: a teleportation that is not its user's alone, or that acts near its arrival — the pure part. "Itself or a willing demon"
 * (`teleport.mover`), "along with its rider" (`teleport.passengers.rider`), "fills a 10-foot Cube within 5 feet of it"
 * (`teleport.area.near`), "until the end of its next turn" (`zoneLasts.until`).
 */

/** What a creature's subtype must contain for each word of the texts; French sheets write the subtype in French. */
const SUBTYPES = Object.freeze({ demon: /\bd[eé]mons?\b/i });

/** Does a creature's subtype answer the one asked ("demon")? No subtype asked: every creature does. */
export function subtypeMatches(wanted, subtype) {
  if ( !wanted ) return true;
  const text = String(subtype ?? "");
  return SUBTYPES[wanted] ? SUBTYPES[wanted].test(text) : text.toLowerCase().includes(String(wanted).toLowerCase());
}

/** The bounding box of an area's shape (a rectangle turned around its anchor, a circle), or null. */
export function shapeBox(shape) {
  if ( (shape?.type === "circle") && (shape.radius > 0) ) {
    return { left: shape.x - shape.radius, right: shape.x + shape.radius, top: shape.y - shape.radius, bottom: shape.y + shape.radius };
  }
  if ( (shape?.type !== "rectangle") || !(shape.width > 0) || !(shape.height > 0) ) return null;
  const angle = ((shape.rotation ?? 0) * Math.PI) / 180;
  const left = -(shape.anchorX ?? 0) * shape.width, top = -(shape.anchorY ?? 0) * shape.height;
  const corners = [[left, top], [left + shape.width, top], [left, top + shape.height], [left + shape.width, top + shape.height]]
    .map(([x, y]) => [shape.x + (x * Math.cos(angle)) - (y * Math.sin(angle)), shape.y + (x * Math.sin(angle)) + (y * Math.cos(angle))]);
  const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** The empty space between two boxes, in pixels, on the axis where it is the largest (0: they touch, or overlap). */
export function boxGap(a, b) {
  return Math.max(0, b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
}

/**
 * Is an area placed "within `reach` of" a creature's space? Counted like the distance between two creatures: 5 feet is the space in
 * contact. An unreadable shape is not judged (true).
 * @param {object} shape                 The region's shape, in pixels.
 * @param {{left: number, right: number, top: number, bottom: number}} body  The creature's space.
 * @param {{reach: number, cell: number, perUnit: number}} grid  The reach and the side of a square in the scene's unit; pixels per unit.
 */
export function areaWithin(shape, body, { reach, cell, perUnit }) {
  const box = shapeBox(shape);
  if ( !box ) return true;
  return boxGap(box, body) <= (Math.max(0, reach - cell) * perUnit) + 1;
}

/**
 * Do two spaces overlap (a rider in the space of its steed)? Contact alone does not count. In height too (`feet`, `head`) and on the
 * same scene level (`level`), when both are known: whoever flies above the steed, or stands on another floor, is not on it.
 */
export function sharesSpaceWith(a, b) {
  if ( (a.level ?? null) !== (b.level ?? null) ) return false;
  if ( [a.feet, a.head, b.feet, b.head].every(Number.isFinite) && ((a.feet >= b.head - 1e-6) || (b.feet >= a.head - 1e-6)) ) return false;
  return (a.left < b.right - 1) && (b.left < a.right - 1) && (a.top < b.bottom - 1) && (b.top < a.bottom - 1);
}

/**
 * Who leaves with a steed "along with its rider", among those who share its space. Only a Tiny creature may simply stand in another's
 * space (Player's Handbook 2024, moving around other creatures): any other one there is its rider, and goes unasked. A Tiny one — a
 * familiar — goes only if its user says it rides; beside a rider, it is not asked about.
 * @param {{tiny: boolean}[]} sharing
 * @param {number} count  How many riders the text takes along.
 * @returns {{taken: object[], asked: object[]}}
 */
export function ridersAmong(sharing, count) {
  const riders = sharing.filter(c => !c.tiny);
  if ( !riders.length ) return { taken: [], asked: sharing };
  return (riders.length <= count) ? { taken: riders, asked: [] } : { taken: [], asked: riders };
}

/**
 * An area that lasts "until the end of its creature's next turn", when a turn ends: is it that one? Placed during a turn of the same
 * combatant, that turn does not count.
 * @param {{combat: string, combatant: string, round: number, turn: number|null, at?: string}|null} mark  What the area recorded.
 * @param {string} combat                                                    The combat whose turn changes.
 * @param {{combatantId: string|null, round: number, turn: number|null}|null} prior  The turn that ends.
 */
export function endsWithTurn(mark, combat, prior) {
  if ( !mark || (mark.at !== "end") || (mark.combat !== combat) || !prior || (prior.combatantId !== mark.combatant) ) return false;
  return (prior.round > mark.round) || ((prior.round === mark.round) && (prior.turn > mark.turn));
}
