/**
 * L'espace en trois dimensions (SPEC §14.2, P2) : hauteur d'une créature, tranche d'élévation
 * qu'elle occupe, écart vertical entre deux tranches, tranche d'élévation d'une zone d'effet
 * d'après sa forme, point d'origine d'une zone. Fonctions pures, aucune dépendance à Foundry.
 *
 * Unités : les élévations et les tailles de zone sont dans l'unité de la grille (celle des
 * élévations de token), la profondeur d'un token en cases (`depth` du cœur V14, un token va de
 * `elevation` à `elevation + depth × distance d'une case`, client/documents/token.mjs:3251).
 */

/**
 * Hauteur d'une créature en cases. dnd5e 6 la renseigne d'après la taille quand la synchronisation
 * des tokens est active (`tokenSizeSync`, documents/actor/actor.mjs:428 : largeur, hauteur ET profondeur
 * = taille) ; sans elle, ou pour un token importé d'une version antérieure, `depth` reste à 1, sa
 * valeur par défaut : on tient alors une créature pour aussi haute que large — un Grand occupe un cube
 * de 10 ft. Une profondeur réglée sur le token (≠ 1, à la main ou par dnd5e) l'emporte.
 * @param {{width?: number, height?: number, depth?: number}} size
 * @returns {number}
 */
export function depthOf({ width=1, height=1, depth=1 }={}) {
  if ( depth !== 1 ) return depth;
  return Math.max(1, width, height);
}

/**
 * Tranche verticale occupée : des pieds à la tête.
 * @param {{elevation?: number, depth?: number}} position  `depth` en cases (voir `depthOf`).
 * @param {number} gridDistance  Distance d'une case, unité de la grille.
 * @returns {{bottom: number, top: number}}
 */
export function verticalExtent({ elevation=0, depth=1 }={}, gridDistance) {
  return { bottom: elevation, top: elevation + (depth * gridDistance) };
}

/** Écart vertical entre deux tranches : 0 quand elles se chevauchent. */
export function verticalGap(a, b) {
  return Math.max(0, b.bottom - a.top, a.bottom - b.top);
}

/**
 * Tranche d'élévation d'une zone d'effet, d'après la forme déclarée par dnd5e
 * (`CONFIG.DND5E.areaTargetTypes`) et l'élévation d'origine (celle du lanceur, faute de visée
 * verticale dans l'interface — dnd5e ne pose la zone qu'à plat, template-placement.mjs:138).
 *
 *  - sphère (et cercle) : centrée sur l'élévation d'origine, rayon en haut comme en bas ;
 *  - émanation (`radius`) : autour du corps du lanceur, des pieds moins le rayon à la tête plus le rayon ;
 *  - cube (et carré) : posé sur l'élévation d'origine, aussi haut que large ;
 *  - cylindre : posé, de la hauteur déclarée (à défaut, aussi haut que son diamètre) ;
 *  - cone (issue #380): the envelope of a level cone whose point is at the caster's mid-height — half its length above and below
 *    that height; who is really inside is then judged by `withinCone` ;
 *  - ligne : à plat, de l'épaisseur du lanceur ou de sa largeur, la plus grande des deux ;
 *  - mur : posé, de sa hauteur (à défaut, de sa largeur) ; anneau : posé, de sa hauteur (à défaut, comme une sphère).
 *
 * @param {{type: string, size?: number, width?: number, height?: number}} area  Unité de la grille.
 * @param {{elevation?: number, depth?: number}} origin  Position du lanceur (`depth` en cases).
 * @param {number} gridDistance
 * @returns {{bottom: number, top: number}|null}  null : forme inconnue ou sans taille, on ne touche à rien.
 */
export function regionElevationFor({ type, size, width, height, tilt=0, angle=null }, { elevation=0, depth=1 }={}, gridDistance) {
  const has = v => Number.isFinite(v) && (v > 0);
  const e = elevation;
  const body = depth * gridDistance;
  switch ( type ) {
    case "sphere":
    case "circle":
      return has(size) ? { bottom: e - size, top: e + size } : null;
    case "radius":
      return has(size) ? { bottom: e - size, top: e + body + size } : null;
    case "cube":
    case "square":
      return has(size) ? { bottom: e, top: e + size } : null;
    case "cylinder":
      return has(size) ? { bottom: e, top: e + (has(height) ? height : 2 * size) } : null;
    case "cone":
      if ( !has(size) ) return null;
      if ( !tilt ) return { bottom: e + (body / 2) - (size / 2), top: e + (body / 2) + (size / 2) };
      return { bottom: e + (body / 2) - tiltedConeHalf(size, tilt, angle), top: e + (body / 2) + tiltedConeHalf(size, tilt, angle) };
    case "line": {
      // Issue #380 step 8 (AOE-46): level, the box swept over the height of its creator's space — from its feet to the larger of its
      // width and its height, so no caster's size spares the ground. Tilted on purpose (step 8b), a true box as high as it is wide from
      // the caster's mid-height, its far end rising or sinking.
      if ( !has(size) ) return null;
      const w = has(width) ? width : gridDistance;
      if ( !tilt ) return { bottom: e, top: e + Math.max(w, body) };
      const half = lineHalf(size, has(width) ? width : gridDistance, tilt);
      return { bottom: e + (body / 2) - half, top: e + (body / 2) + half };
    }
    case "wall":
      return has(size) ? { bottom: e, top: e + (has(height) ? height : (has(width) ? width : body)) } : null;
    case "ring":
      if ( !has(size) ) return null;
      return has(height) ? { bottom: e, top: e + height } : { bottom: e - size, top: e + size };
    default:
      return null;
  }
}

/** Issue #380 step 8: half the band of a Line around its start — half its width, plus the rise of its far end when tilted. */
function lineHalf(size, width, tilt=0) {
  const phi = (tilt * Math.PI) / 180;
  return (size * Math.abs(Math.sin(phi))) + ((width / 2) * Math.cos(phi));
}

/**
 * Issue #380 step 5: half the band of a tilted Cone, around its point — the reach of its far disc (its length along the axis, the
 * opening around it) above or below, whichever is further, never more than its length.
 */
function tiltedConeHalf(size, tilt, angle) {
  const phi = (tilt * Math.PI) / 180;
  const k = Math.tan(((Number.isFinite(angle) ? angle : DEFAULT_CONE_ANGLE) * Math.PI) / 360);
  return Math.min(size, size * (Math.abs(Math.sin(phi)) + (k * Math.cos(phi))));
}

/** The core's default Cone opening (CONFIG.MeasuredTemplate.defaults.angle), for a tilted Cone stored without its own. */
const DEFAULT_CONE_ANGLE = 53.13;

/**
 * Issue #380 step 5 (AOE-V11, AOE-V12): how much a Cone tilts toward an aimed height. `rise` is the aimed height minus the Cone's point,
 * `flat` the distance on the map from the point to the aimed point (same units). Up is positive; steeper than `max`, it is held there.
 * @returns {{tilt: number, held: boolean}}  Degrees.
 */
export function coneTiltOf(rise, flat, max=60) {
  if ( !(Math.abs(rise) > 1e-6) ) return { tilt: 0, held: false };
  const raw = (Math.atan2(rise, Math.max(flat, 0)) * 180) / Math.PI;
  const held = Math.abs(raw) > max;
  return { tilt: held ? Math.sign(raw) * max : raw, held };
}

/**
 * Issue #380 step 5 (AOE-V13): the opening of a tilted Cone's drawing on the map — the widest angle its sides make seen from above,
 * so that the drawing holds the whole true cone. A Cone of half-opening a, tilted by t, spreads on the map by atan(sin a /
 * sqrt(cos²a cos²t − sin²a sin²t)) on each side; level, its own opening. Full turn when a side points straight up or down.
 * @param {number} angle  Full opening, degrees.
 * @param {number} tilt   Degrees.
 */
export function coneDrawAngle(angle, tilt) {
  if ( !tilt ) return angle;
  const a = (angle * Math.PI) / 360, t = (tilt * Math.PI) / 180;
  const room = ((Math.cos(a) * Math.cos(t)) ** 2) - ((Math.sin(a) * Math.sin(t)) ** 2);
  if ( room <= 1e-9 ) return 360;
  return Math.min(360, (2 * Math.atan(Math.sin(a) / Math.sqrt(room)) * 180) / Math.PI);
}

/**
 * Issue #380 step 4: the height band of an area cast at a point, from what was aimed at — `aim.z` the aimed height (a token's
 * middle, else the ground), `aim.ground` the ground under the point, `aim.onToken` whether a token was aimed at. A Sphere is centred
 * on the aimed height; a Cylinder always stands on the ground; a Cube is centred on an aimed token's middle, else rests on the
 * ground, as high as it is wide. null for any other shape: its band stays the caster's (`regionElevationFor`).
 * @param {{type: string, size?: number, height?: number}} area  Grid units.
 * @param {{z: number, ground: number, onToken: boolean}} aim
 * @returns {{bottom: number, top: number}|null}
 */
export function aimedBandFor({ type, size, height }, aim) {
  if ( !(Number.isFinite(size) && (size > 0)) || !aim ) return null;
  switch ( type ) {
    case "sphere":
    case "circle":
      return { bottom: aim.z - size, top: aim.z + size };
    case "cylinder":
      return { bottom: aim.ground, top: aim.ground + ((Number.isFinite(height) && (height > 0)) ? height : 2 * size) };
    case "cube":
    case "square":
      return aim.onToken ? { bottom: aim.z - (size / 2), top: aim.z + (size / 2) } : { bottom: aim.ground, top: aim.ground + size };
    default:
      return null;
  }
}

/**
 * Point d'origine d'une zone, en pixels, d'après sa première forme (formes de région du cœur V14,
 * common/data/data.mjs) : centre d'un cercle ou d'une ellipse, origine d'un cône, d'une ligne ou
 * d'un anneau, centre d'un rectangle (son origine décalée par son ancre), origine ou centre de
 * masse d'un polygone, origine d'une forme « cases de grille » (14.370) quand elle en a une. Pour une émanation, une forme
 * de token ou une forme inconnue, `fallback` (le centre du token d'origine, que l'adaptateur connaît). Une forme « trou »
 * (`hole`, une case épargnée dans une Boule de feu prudente) n'est jamais l'origine : on prend la première forme pleine.
 * @param {object[]} shapes
 * @param {{x: number, y: number}|null} fallback
 * @returns {{x: number, y: number}|null}
 */
export function originPointOfShapes(shapes, fallback=null) {
  const shape = shapes?.find(s => !s?.hole);
  if ( !shape ) return fallback;
  switch ( shape.type ) {
    case "grid":
      return (shape.origin && Number.isFinite(shape.origin.x) && Number.isFinite(shape.origin.y))
        ? { x: shape.origin.x, y: shape.origin.y } : fallback;
    case "circle":
    case "ellipse":
    case "cone":
    case "line":
    case "ring":
      return { x: shape.x, y: shape.y };
    case "rectangle":
      return { x: shape.x + ((0.5 - (shape.anchorX ?? 0)) * shape.width), y: shape.y + ((0.5 - (shape.anchorY ?? 0)) * shape.height) };
    case "polygon": {
      if ( shape.origin && Number.isFinite(shape.origin.x) ) return { x: shape.origin.x, y: shape.origin.y };
      const points = shape.points ?? [];
      const n = points.length / 2;
      if ( !n ) return fallback;
      let x = 0, y = 0;
      for ( let i = 0; i < points.length; i += 2 ) { x += points[i]; y += points[i + 1]; }
      return { x: x / n, y: y / n };
    }
    default:
      return fallback;
  }
}

/* -------------------------------------------- */
/*  Une vraie sphère                            */
/* -------------------------------------------- */

/**
 * Distance d'un point à une boîte alignée sur les axes (0 si le point est dedans). Mêmes unités
 * partout : l'appelant convertit les élévations dans l'unité des x, y.
 * @param {{x: number, y: number, z: number}} point
 * @param {{x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}} box
 */
export function pointBoxDistance(point, box) {
  const dx = Math.max(box.x0 - point.x, 0, point.x - box.x1);
  const dy = Math.max(box.y0 - point.y, 0, point.y - box.y1);
  const dz = Math.max(box.z0 - point.z, 0, point.z - box.z1);
  return Math.hypot(dx, dy, dz);
}

/**
 * Une créature (sa boîte) est-elle dans une sphère ? La tranche d'élévation d'une région fait d'une
 * sphère un cylindre : dans les coins du cylindre, hors de la sphère, une créature est épargnée (P2).
 * @param {{x: number, y: number, z: number, radius: number}} sphere
 * @param {object} box  Voir `pointBoxDistance`.
 */
export function withinSphere(sphere, box) {
  return pointBoxDistance(sphere, box) <= sphere.radius + 1e-6;
}

/* -------------------------------------------- */
/*  A true Cone (issue #380)                    */
/* -------------------------------------------- */

/**
 * Issue #380, step 1: does a creature (its box, feet to head) reach inside a true Cone, aimed level? The cone's point is at
 * (x, y, z), its axis points along `rotation` (degrees, the core's convention: 0 = towards +x) and stays level; its full opening is
 * `angle` (degrees, the region shape's own angle); it reaches `length` from its point. Same units everywhere (pixels).
 * Exact for the opening: the highest "room" k²t² − s² (t along the axis, s across it, k the tangent of half the angle) over the
 * box's footprint is compared with the height between the point and the box. The length is the distance from the point to the box,
 * like the core's round-ended cone; near the far rim, a box reaching the length and the opening only at two different corners is
 * still counted (the creature's centre is already inside the drawing there).
 * @param {{x: number, y: number, z: number, rotation: number, angle: number, length: number}} cone
 * @param {{x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}} box
 * @returns {boolean}
 */
export function withinCone(cone, box) {
  const eps = 1e-6;
  if ( pointBoxDistance(cone, box) > cone.length + eps ) return false;
  if ( cone.tilt ) return minOverBox(coneGapOf(cone), box) <= 1e-3;
  const r = (cone.rotation * Math.PI) / 180;
  const ux = Math.cos(r), uy = Math.sin(r);
  const k = Math.tan((cone.angle * Math.PI) / 360);
  const local = ([x, y]) => ({ t: ((x - cone.x) * ux) + ((y - cone.y) * uy), s: ((y - cone.y) * ux) - ((x - cone.x) * uy) });
  const corners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(local);
  const footprint = clipAhead(corners);
  if ( !footprint.length ) return false;
  const room = p => (k * k * p.t * p.t) - (p.s * p.s);
  let best = -Infinity;
  footprint.forEach((p, i) => {
    const q = footprint[(i + 1) % footprint.length];
    best = Math.max(best, room(p));
    const dt = q.t - p.t, ds = q.s - p.s;
    const a = (k * k * dt * dt) - (ds * ds);
    if ( a >= 0 ) return;   // convex along this edge: its ends hold the highest room
    const l = -((k * k * p.t * dt) - (p.s * ds)) / a;
    if ( (l > 0) && (l < 1) ) best = Math.max(best, room({ t: p.t + (l * dt), s: p.s + (l * ds) }));
  });
  const dz = Math.max(box.z0 - cone.z, 0, cone.z - box.z1);
  return best >= (dz * dz) - eps;
}

/**
 * Issue #380 step 5: how far a point is outside a tilted true Cone (`cone.tilt` degrees up from level along `rotation`); zero or less
 * inside. The larger of "beyond the opening" and "beyond the length", both convex in the point, so the gap is convex too.
 * @param {{x: number, y: number, z: number, rotation: number, angle: number, length: number, tilt?: number}} cone
 * @param {{x: number, y: number, z: number}} p
 */
export function coneGap(cone, p) {
  return coneGapOf(cone)(p);
}

/** `coneGap` for one Cone, its axis and opening worked out once. */
export function coneGapOf(cone) {
  const r = (cone.rotation * Math.PI) / 180, t = ((cone.tilt ?? 0) * Math.PI) / 180;
  const ux = Math.cos(t) * Math.cos(r), uy = Math.cos(t) * Math.sin(r), uz = Math.sin(t);
  const k = Math.tan((cone.angle * Math.PI) / 360);
  return p => {
    const dx = p.x - cone.x, dy = p.y - cone.y, dz = p.z - cone.z;
    const along = (dx * ux) + (dy * uy) + (dz * uz);
    const len2 = (dx * dx) + (dy * dy) + (dz * dz);
    return Math.max(Math.sqrt(Math.max(0, len2 - (along * along))) - (k * along), Math.sqrt(len2) - cone.length);
  };
}

/** The least value of a convex function over a box (nested ternary searches: the least over the other axes stays convex). */
function minOverBox(f, box, steps=24) {
  const least = (lo, hi, g) => {
    for ( let i = 0; i < steps; i++ ) {
      const a = lo + ((hi - lo) / 3), b = hi - ((hi - lo) / 3);
      if ( g(a) <= g(b) ) hi = b; else lo = a;
    }
    return g((lo + hi) / 2);
  };
  return least(box.x0, box.x1, x => least(box.y0, box.y1, y => least(box.z0, box.z1, z => f({ x, y, z }))));
}

/** The part of a polygon (points {t, s}) in front of the cone's point (t ≥ 0): one half-plane cut. */
function clipAhead(points) {
  const out = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    if ( p.t >= 0 ) out.push(p);
    if ( (p.t >= 0) !== (q.t >= 0) ) {
      const l = p.t / (p.t - q.t);
      out.push({ t: 0, s: p.s + (l * (q.s - p.s)) });
    }
  });
  return out;
}

/**
 * Deux positions se chevauchent-elles verticalement (des pieds à la tête) ? Un grimpeur à 10 ft au-dessus d'une case occupée n'en
 * occupe pas l'espace (§192 : occupation en trois dimensions). Tête contre pieds compte comme un contact.
 * @param {{elevation?: number, depth?: number}} a
 * @param {{elevation?: number, depth?: number}} b
 * @param {number} gridDistance
 */
export function overlapsVertically(a, b, gridDistance) {
  return verticalGap(verticalExtent(a, gridDistance), verticalExtent(b, gridDistance)) <= 1e-6;
}

/* -------------------------------------------- */
/*  Zones de plusieurs formes (§286)            */
/* -------------------------------------------- */

/**
 * Le rectangle d'une forme « rectangle » de région, axes alignés (ancre comprise), ou null pour une autre forme.
 * @param {{type: string, x: number, y: number, width: number, height: number, anchorX?: number, anchorY?: number}} shape
 * @returns {{x0: number, y0: number, x1: number, y1: number}|null}
 */
export function rectOfShape(shape) {
  if ( (shape?.type !== "rectangle") || !Number.isFinite(shape.width) || !Number.isFinite(shape.height) ) return null;
  const x0 = shape.x - ((shape.anchorX ?? 0) * shape.width), y0 = shape.y - ((shape.anchorY ?? 0) * shape.height);
  return { x0, y0, x1: x0 + shape.width, y1: y0 + shape.height };
}

/** Le point est-il dans le rectangle (bords compris) ? */
export function pointInRect(point, rect) {
  return !!rect && (point.x >= rect.x0 - 1e-6) && (point.x <= rect.x1 + 1e-6) && (point.y >= rect.y0 - 1e-6) && (point.y <= rect.y1 + 1e-6);
}

/**
 * §286 : des cubes « contigus » (Tempête de feu : « chaque cube doit être contigu à au moins un autre ») — tous reliés de proche en
 * proche par une face commune (un chevauchement compte, un coin seul non). Moins de deux rectangles : contigus.
 * @param {Array<{x0: number, y0: number, x1: number, y1: number}>} rects
 */
export function contiguousRects(rects) {
  if ( rects.length < 2 ) return true;
  const eps = 1e-6;
  const span = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  const touch = (a, b) => {
    const sx = span(a.x0, a.x1, b.x0, b.x1), sy = span(a.y0, a.y1, b.y0, b.y1);
    return ((sx > eps) && (sy > -eps)) || ((sy > eps) && (sx > -eps));
  };
  const seen = new Set([0]);
  const queue = [0];
  while ( queue.length ) {
    const i = queue.shift();
    rects.forEach((r, j) => { if ( !seen.has(j) && touch(rects[i], r) ) { seen.add(j); queue.push(j); } });
  }
  return seen.size === rects.length;
}

/**
 * §286 : une zone de plusieurs formes (Nuée de météores : quatre sphères ; Tempête de feu : dix cubes) prend une créature si UNE de
 * ses formes la contient et l'atteint — chaque forme a son point d'origine. Ce que la créature devient pour `areaTargets` :
 * `inVolume` (false : hors de toute forme), `lineOfEffect` (false : chaque forme qui la contient est arrêtée par un plancher).
 * @param {Array<{inShape: boolean|null, lineOfEffect: boolean|null}>} results  Une ligne par forme ; null : on ne sait pas.
 * @returns {{inVolume: boolean|null, lineOfEffect: boolean|null}}
 */
export function anyShapeTakes(results) {
  if ( !results?.length ) return { inVolume: null, lineOfEffect: null };
  const takes = results.find(r => (r.inShape !== false) && (r.lineOfEffect !== false));
  if ( takes ) return { inVolume: takes.inShape ?? null, lineOfEffect: takes.lineOfEffect ?? null };
  if ( results.some(r => r.inShape !== false) ) return { inVolume: null, lineOfEffect: false };
  return { inVolume: false, lineOfEffect: null };
}

/**
 * Issue #380 step 8 (AOE-46): a Line's true box — from its start (x, y, z: the caster's mid-height) along `rotation` (degrees, level)
 * tilted by `tilt` (degrees, up > 0), `length` long, `width` wide and as high as it is wide; pixels. The gap of a point: ≤ 0 inside.
 */
export function lineGapOf({ x, y, z, rotation=0, length, width, tilt=0 }) {
  const r = (rotation * Math.PI) / 180, t = (tilt * Math.PI) / 180;
  const u = [Math.cos(t) * Math.cos(r), Math.cos(t) * Math.sin(r), Math.sin(t)];
  const across = [-Math.sin(r), Math.cos(r), 0];
  const up = [-Math.sin(t) * Math.cos(r), -Math.sin(t) * Math.sin(r), Math.cos(t)];
  const half = width / 2;
  return p => {
    const d = [p.x - x, p.y - y, p.z - z];
    const dot = v => (d[0] * v[0]) + (d[1] * v[1]) + (d[2] * v[2]);
    return Math.max(Math.abs(dot(u) - (length / 2)) - (length / 2), Math.abs(dot(across)) - half, Math.abs(dot(up)) - half);
  };
}

/** Issue #380 step 8: does a creature's box (pixels, feet to head) reach into a Line's true box? */
export function withinLine(line, box) {
  if ( !(line.length > 0) || !(line.width > 0) ) return false;
  return minOverBox(lineGapOf(line), box) <= 1e-3;
}

/**
 * Issue #380 step 8 (AOE-42): an Emanation holds every point within `size` of the space its creature fills — its footprint from feet
 * to head (`around`, a box in pixels) — measured in three dimensions: past the corners of that box, the reach rounds off. A creature is
 * in it when its own box comes within `size` of the caster's box.
 * @param {{around: {x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}, size: number}} emanation
 * @param {{x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}} box
 */
export function withinEmanation({ around, size }, box) {
  const gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);
  const d = Math.hypot(gap(around.x0, around.x1, box.x0, box.x1), gap(around.y0, around.y1, box.y0, box.y1),
    gap(around.z0, around.z1, box.z0, box.z1));
  return d <= size + 1e-6;
}

/**
 * Issue #380 step 8b: the flat drawing of a tilted Line — the shadow of its true box on the map. Along the aimed direction the box
 * reaches from half its width times |sin t| behind its start to its length times cos t plus as much ahead; across, its width as drawn.
 * The drawing starts that far back and is that long: every point of the true Line falls inside it, and no more. Level: unchanged.
 * @param {{x: number, y: number, rotation: number, length: number, width: number, tilt?: number}} line  The true Line (pixels).
 * @returns {{x: number, y: number, length: number}}  The drawn line's start and length.
 */
export function lineDrawOf({ x, y, rotation=0, length, width, tilt=0 }) {
  if ( !tilt ) return { x, y, length };
  const t = (tilt * Math.PI) / 180, r = (rotation * Math.PI) / 180;
  const back = (width / 2) * Math.abs(Math.sin(t));
  return { x: x - (back * Math.cos(r)), y: y - (back * Math.sin(r)), length: (length * Math.cos(t)) + (2 * back) };
}

/**
 * Issue #380 step 8b: the tilt an aimed area takes by its shape. A Cone is held at 60° (its drawing would pass a full turn, step 5); a
 * Line is not held — it may point straight up or down, its drawing shrinking to its width; a Cube, a Sphere, anything else stays level.
 */
export function areaTiltOf(type, rise, flat) {
  if ( type === "cone" ) return coneTiltOf(rise, flat);
  if ( type === "line" ) return coneTiltOf(rise, flat, 90);
  return { tilt: 0, held: false };
}

/**
 * Issue #380 step 8b: does a level Line already take this creature? Its band — from its caster's feet to the larger of its width and
 * the caster's height (AOE-46) — meets the creature's body. A Line aimed at such a creature stays level: on a flat table, a big caster
 * aiming at a small creature on its floor does not tilt down and pass under the ones behind it. Heights in scene units.
 * @param {{elevation: number, height: number, width: number}} caster  The caster's feet and height, the Line's width.
 * @param {{bottom: number, top: number}} body  The aimed creature, feet to head.
 */
export function levelLineTakes({ elevation, height, width }, body) {
  return (body.bottom < elevation + Math.max(width, height)) && (body.top > elevation);
}

/** Issue #380 step 8b: the true start of a tilted Line from its drawing (`lineDrawOf` undone). */
export function lineStartOf({ x, y, rotation=0, width, tilt=0 }) {
  if ( !tilt ) return { x, y };
  const back = (width / 2) * Math.abs(Math.sin((tilt * Math.PI) / 180)), r = (rotation * Math.PI) / 180;
  return { x: x + (back * Math.cos(r)), y: y + (back * Math.sin(r)) };
}

/**
 * Issue #380 step 9 (model 1): the levels an area's band meets — every level whose own band `[bottom, top]` (±Infinity when open)
 * overlaps the area's. A touch is not a crossing: a band ending exactly at a level's floor reaches only that floor's plane, where a
 * creature of the level above stands on it, not in it — so both bounds are strict, as the core counts a region's top (token.mjs:3261).
 * @param {{bottom: number, top: number}} band  Scene units.
 * @param {{id: string, bottom: number, top: number}[]} levels
 * @returns {string[]}  The ids, in the order given.
 */
export function levelsCrossed(band, levels) {
  if ( !band || !Number.isFinite(band.bottom) || !Number.isFinite(band.top) ) return [];
  return levels.filter(l => (band.bottom < (l.top ?? Infinity)) && (band.top > (l.bottom ?? -Infinity))).map(l => l.id);
}

/**
 * Issue #380 step 9a: where a ray from height `z0` to height `z1` runs inside each level's band, as fractions of its length — walls
 * belong to a level and stand over its whole band, so a ray meets a level's walls only over that stretch. A bound counts for both
 * levels it separates. A level the ray never enters is left out.
 * @param {number} z0
 * @param {number} z1
 * @param {{id: string, bottom: number, top: number}[]} levels  ±Infinity when open.
 * @returns {{id: string, tMin: number, tMax: number}[]}
 */
export function levelSpans(z0, z1, levels) {
  const out = [];
  for ( const { id, bottom, top } of levels ) {
    let tMin = 0, tMax = 1;
    if ( z0 === z1 ) {
      if ( (z0 < bottom) || (z0 > top) ) continue;
    } else {
      const a = (bottom - z0) / (z1 - z0), b = (top - z0) / (z1 - z0);
      tMin = Math.max(0, Math.min(a, b)); tMax = Math.min(1, Math.max(a, b));
      if ( tMin > tMax ) continue;
    }
    out.push({ id, tMin, tMax });
  }
  return out;
}
