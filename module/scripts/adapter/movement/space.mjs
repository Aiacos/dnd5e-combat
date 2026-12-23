/**
 * L'espace en trois dimensions, lu dans Foundry pour le cœur (core/movement/space.mjs) — P2, SPEC §14.2.
 *
 *  - **Tranche d'élévation d'une zone de sort.** dnd5e 6 pose la région d'un sort sans hauteur
 *    (`// TODO: Set elevation based on shape's height`, canvas/template-placement.mjs:138) : une
 *    sphère de 20 ft est une colonne infinie. Le moteur la lui donne d'après la forme et la taille
 *    de l'activité, à la pose (hook `dnd5e.createMeasuredTemplate`, dans les données de création :
 *    la région naît avec, et BLFX — qui ne touche pas à une région dont `bottom` et `top` sont finis,
 *    helperFunctions.js:1200 — la laisse), ou après coup pour une région créée sans (connecteur).
 *    Une fois `elevation.bottom/top` écrits, le cœur fait le reste : `TokenDocument#testInsideRegion`
 *    filtre par la tranche (client/documents/token.mjs:3246-3258).
 *  - **Ligne d'effet d'une zone.** Un plancher est une **Surface** (région à comportement
 *    `defineSurface`) : une explosion à l'étage n'atteint pas le dessous si le plancher arrête le
 *    déplacement. Testé par le lancer de rayon 3D de la scène (`Scene#testSurfaceCollision`,
 *    client/documents/scene.mjs:810, type `move` : ce qui arrête un corps arrête un effet) entre le
 *    point d'origine de la zone, à mi-hauteur de sa tranche, et les yeux de la créature.
 *
 * Vérifié dans le cœur 14.368 : `Region.elevation.bottom/top` nullables (null = infini,
 * common/documents/region.mjs:56-59) ; `Scene#getSurfaces` sans `level` rend toutes les surfaces
 * (scene.mjs:793) — un plancher est un plancher, quel que soit le niveau où il est affiché.
 */

import { levelSpans, levelLineTakes, regionElevationFor, aimedBandFor, originPointOfShapes, withinSphere, withinCone, withinLine, withinEmanation, rectOfShape, pointInRect, anyShapeTakes, areaTiltOf, lineStartOf } from "../../core/movement/space.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { committedPosition, tokenCenter } from "../turn/turn.mjs";
import { readUnitFactors, lengthIn } from "./units.mjs";
import { eyeElevation, isBuried } from "../attack/cover.mjs";
import { groundUnder, groundAt, levelAt } from "./altitude.mjs";
import { templateOf } from "../areas/template.mjs";
import { shapeHolds } from "../table/pointed.mjs";

let available = false;
export function setSpaceAvailable(value) { available = !!value; }
export function isSpaceAvailable() { return available; }

/** Ce que ce fichier demande au cœur, contrôlé une fois à `ready`. */
export function checkSpaceApi() {
  const missing = [];
  if ( typeof CONFIG.Scene?.documentClass?.prototype?.testSurfaceCollision !== "function" ) missing.push("Scene#testSurfaceCollision");
  if ( typeof CONFIG.Region?.documentClass?.prototype?.includedInLevel !== "function" ) missing.push("Region#includedInLevel");
  return missing;
}

/**
 * Forme et dimensions de la zone d'une activité, unité de la grille. Les dimensions écrites par
 * dnd5e dans les flags de la région (`flags.dnd5e.dimensions`, déjà converties) sont préférées ;
 * sinon on lit l'activité (`target.template`, valeurs préparées en nombres, data/shared/target-field.mjs:145)
 * et on convertit son unité vers celle de la grille.
 * @param {Activity} activity
 * @param {Scene} scene
 * @param {{size?: number, width?: number, height?: number, units?: string}|null} [dimensions]
 * @returns {{type: string, size?: number, width?: number, height?: number}|null}
 */
export function areaOf(activity, scene, dimensions=null) {
  const template = templateOf(activity);   // §86 : ou celui que le contenu fournit
  const type = template?.type;
  if ( !type ) return null;
  const units = scene.grid.units;
  if ( dimensions && (dimensions.units === units) ) return { type, size: dimensions.size, width: dimensions.width, height: dimensions.height };
  const factors = readUnitFactors();
  const to = v => {
    const n = Number(v);
    if ( !Number.isFinite(n) ) return undefined;
    if ( !template.units ) return n;
    return lengthIn(n, template.units, units, factors);
  };
  return { type, size: to(template.size), width: to(template.width), height: to(template.height) };
}

/**
 * La tranche d'élévation que la zone d'une activité doit recevoir, ou null si on ne sait pas.
 * @param {Activity} activity
 * @param {object} context
 * @param {Scene} context.scene
 * @param {TokenDocument|null} [context.originToken]  Le lanceur : son élévation est celle de la zone.
 * @param {object|null} [context.dimensions]          `flags.dnd5e.dimensions` de la région, s'ils existent.
 * @returns {{bottom: number, top: number, topInclusive: boolean}|null}
 */
export function elevationSliceFor(activity, { scene, originToken=null, dimensions=null, cone=null }) {
  let area = areaOf(activity, scene, dimensions);
  if ( !area ) return null;
  // Issue #380 step 5: a tilted Cone's band reaches as far as its tilt takes it (`regionElevationFor`).
  if ( cone?.tilt && ["cone", "line"].includes(area.type) ) area = { ...area, tilt: cone.tilt, angle: cone.angle ?? null };
  const origin = originToken ? committedPosition(originToken) : { elevation: 0, depth: 1 };
  const slice = regionElevationFor(area, origin, scene.grid.distance);
  return slice ? { ...slice, topInclusive: false } : null;
}

/** Issue #380 step 5: the region flag of a tilted Cone, `{ tilt, angle }` (degrees: its tilt, its true opening). */
export const CONE_FLAG = "cone";

/** Issue #380 step 8b: the region flag of a tilted Line, `{ tilt, length }` (its tilt in degrees, its true length in pixels). */
export const LINE_FLAG = "line";

/** Range units that are lengths: an area cast "at a point within range". */
const LENGTH_UNITS = new Set(["ft", "m", "km", "mi"]);
const AIMED_TYPES = new Set(["sphere", "circle", "cylinder", "cube", "square"]);

/** Issue #380 step 4: an area cast at a point at range (Fireball, Moonbeam, Web) takes its height and level from the aim. */
export function castAtPoint(activity) {
  const range = activity?.range;
  return LENGTH_UNITS.has(range?.units) && (Number(range?.value) > 0) && AIMED_TYPES.has(templateOf(activity)?.type);
}

/**
 * AOE-V06 to AOE-V08: what is aimed at this point — the token under it (the one Foundry highlights, else the one drawn on top), else
 * the ground of the shown level there, whose level is the one holding that ground (a courtyard past a balcony's edge: the lower one).
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @param {string|null} shownLevel
 * @returns {{z: number, ground: number, level: string|null, onToken: boolean, token: TokenDocument|null}}
 */
export function aimAt(scene, point, shownLevel=null) {
  const token = tokenUnder(scene, point, shownLevel);
  if ( token ) {
    const pos = committedPosition(token);
    const level = pos.level ?? shownLevel;
    return { z: eyeElevation(token, pos), ground: groundAt(scene, level, point), level, onToken: true, token };
  }
  const ground = groundAt(scene, shownLevel, point);
  return { z: ground, ground, level: shownLevel ? levelAt(scene, ground, shownLevel) : null, onToken: false, token: null };
}

/** The token aimed at this point, among those drawn there: another level's only where the shown level has no floor above it. */
function tokenUnder(scene, point, shownLevel) {
  const shown = shownLevel ? scene.levels?.get?.(shownLevel) : null;
  const floor = groundAt(scene, shownLevel, point);
  const covers = t => {
    const p = committedPosition(t);
    if ( t.object?.hitArea ) return shapeHolds(t.object, point, p);   // its own shape (a hexagon), where its move is committed
    const w = (p.width ?? 1) * scene.grid.sizeX, h = (p.height ?? 1) * scene.grid.sizeY;
    return (point.x >= p.x) && (point.x < p.x + w) && (point.y >= p.y) && (point.y < p.y + h);
  };
  const seen = t => {
    // Issue #380 step 7: a player never aims at a token it cannot see (hidden, or out of its sight): bare ground, as its aim label says.
    if ( !game.user.isGM && (t.hidden || (t.object && !t.object.isVisible)) ) return false;
    const p = committedPosition(t);
    if ( !shown || !p.level || (p.level === shown.id) ) return true;
    return !!shown.visibility?.levels?.has(p.level) && ((p.elevation ?? 0) >= floor - 1e-6);
  };
  const hover = (canvas?.scene === scene) ? canvas.tokens?.hover?.document : null;
  if ( hover && covers(hover) && seen(hover) ) return hover;
  const top = t => committedPosition(t).elevation ?? 0;
  return scene.tokens.filter(t => covers(t) && seen(t)).sort((a, b) => (top(b) - top(a)) || ((b.sort ?? 0) - (a.sort ?? 0)))[0] ?? null;
}

/**
 * Issue #380 step 4 (AOE-21, AOE-30, AOE-40 to AOE-44): the band, level and origin height of an area cast at a point, from the first
 * origin of its shapes; null for any other area (its band stays the caster's, `elevationSliceFor`).
 * @returns {{slice: object, level: string|null, height: number, aim: object}|null}  `height`: the origin's (a Cylinder's base).
 */
export function aimedPlacementFor(activity, { scene, shapes, dimensions=null, shownLevel=null }) {
  if ( !castAtPoint(activity) ) return null;
  const point = originPointOfShapes((shapes ?? []).map(s => s?.toObject?.() ?? s));
  const area = areaOf(activity, scene, dimensions);
  if ( !point || !area ) return null;
  const aim = aimAt(scene, point, shownLevel);
  const band = aimedBandFor(area, aim);
  if ( !band ) return null;
  const height = (area.type === "cylinder") ? band.bottom : (band.bottom + band.top) / 2;
  return { slice: { ...band, topInclusive: false }, level: aim.level, height, aim };
}

/** La région a-t-elle déjà une tranche (posée par nous, par BLFX, par le MJ) ? Lue à la source : la préparation met ±Infinity. */
export function hasElevationSlice(region) {
  const { bottom, top } = region._source.elevation ?? {};
  return (bottom !== null && bottom !== undefined) || (top !== null && top !== undefined);
}

/**
 * Pour une région déjà créée sans tranche (connecteur, macro) : la calcule et l'écrit, si la région
 * vient d'une activité. Rend la tranche écrite, ou null.
 * @param {RegionDocument} region
 */
export async function ensureRegionElevation(region) {
  if ( !available || hasElevationSlice(region) ) return null;
  const uuid = region.getFlag("dnd5e", "activity");
  if ( !uuid ) return null;
  const activity = await fromUuid(uuid);
  const originUuid = region.getFlag("dnd5e", "origin");
  const originToken = originUuid ? await fromUuid(originUuid) : null;
  const dimensions = region.getFlag("dnd5e", "dimensions") ?? null;
  const shownLevel = (region.levels.size === 1) ? region.levels.first() : ((canvas?.scene === region.parent) ? canvas.level?.id : null);
  let aimed = aimedPlacementFor(activity, { scene: region.parent, shapes: region.shapes, dimensions, shownLevel: shownLevel ?? null });
  // #380 step 4: a wall-restricted area moves to another aimed level only if this client views it — the core cuts a region by walls
  // only for a viewed level and leaves it empty otherwise (client/documents/region.mjs:389-391, 1098-1107). Else it stays as it is.
  const elsewhere = aimed?.level && region.levels.size && !region.levels.has(aimed.level);
  if ( elsewhere && region.restriction?.enabled && !((canvas?.scene === region.parent) && (canvas.level?.id === aimed.level)) ) aimed = null;
  const cone = region.getFlag(MODULE_ID, CONE_FLAG) ?? region.getFlag(MODULE_ID, LINE_FLAG) ?? null;
  const slice = aimed?.slice ?? elevationSliceFor(activity, { scene: region.parent, originToken, dimensions, cone });
  if ( !slice ) return null;
  // Comme dnd5e à la pose (template-placement.mjs:139) : la zone est limitée au niveau du lanceur. Une
  // région créée sans `levels` (connecteur) est « sur tous les niveaux », et BLFX vient alors lui écrire
  // le niveau du lanceur par socket, parfois après que le moteur l'a retirée (« does not exist in the
  // EmbeddedCollection », vu le 2026-09-23) : on le fait d'abord.
  const update = { elevation: slice };
  const level = aimed?.level ?? originToken?._source?.level;
  if ( (!region.levels.size || (elsewhere && aimed)) && level && region.parent.levels?.has?.(level) && !region.levels.has(level) ) update.levels = [level];
  await region.update(update);
  return slice;
}

/**
 * Le point d'origine d'une zone, élevé : le centre de sa forme (le lanceur pour une émanation ou
 * un cône sans origine propre), à mi-hauteur de sa tranche — à défaut de tranche, aux yeux du lanceur.
 * @param {RegionDocument} region
 * @param {TokenDocument|null} originToken
 * @returns {{x: number, y: number, elevation: number}|null}
 */
export function areaOriginOf(region, originToken=null) {
  return originOfShapes(region, region.shapes.map(s => s.toObject?.() ?? s), originToken);
}

/** Le point d'origine élevé de ces formes de la région (la première ; §286 : une seule, pour une zone de plusieurs formes). */
function originOfShapes(region, shapes, originToken) {
  const attached = region.attachment?.token ? region.parent.tokens.get(region.attachment.token) : null;
  const anchor = attached ?? originToken;
  const fallback = anchor ? tokenCenter(anchor) : null;
  const point = originPointOfShapes(shapes, fallback);
  if ( !point ) return null;
  const { bottom, top } = region.elevation;
  const elevation = (Number.isFinite(bottom) && Number.isFinite(top)) ? (bottom + top) / 2
    : (anchor ? eyeElevation(anchor) : (Number.isFinite(bottom) ? bottom : 0));
  return { x: point.x, y: point.y, elevation };
}

/**
 * La sphère d'une zone (sphère ou cercle dnd5e), en pixels : centre de la forme, élévation du lanceur
 * (à mi-hauteur de la tranche), rayon. null pour toute autre forme, ou sans tranche.
 * @param {RegionDocument} region
 * @param {Activity} activity
 * @param {TokenDocument|null} originToken
 * @returns {{x: number, y: number, z: number, radius: number}|null}
 */
export function sphereOf(region, activity, originToken=null) {
  if ( !available ) return null;
  const type = templateOf(activity)?.type;
  if ( (type !== "sphere") && (type !== "circle") ) return null;
  return sphereAt(region, activity, areaOriginOf(region, originToken));
}

/** La sphère de la zone autour de ce point d'origine élevé. */
function sphereAt(region, activity, origin) {
  const scene = region.parent;
  const area = areaOf(activity, scene, region.getFlag("dnd5e", "dimensions") ?? null);
  if ( !area?.size || !origin ) return null;
  const pxPerUnit = scene.grid.size / scene.grid.distance;
  return { x: origin.x, y: origin.y, z: origin.elevation * pxPerUnit, radius: area.size * pxPerUnit };
}

/**
 * §286 : une zone de plusieurs formes (Nuée de météores, Tempête de feu — dnd5e pose les `count` gabarits dans UNE région,
 * canvas/template-placement.mjs:104,132) — chaque forme a son origine et sa sphère : la créature est prise si une forme la contient
 * et l'atteint, une seule fois (`anyShapeTakes`). `{ inVolume, lineOfEffect }`, comme pour une forme seule.
 * @param {RegionDocument} region
 * @param {Activity} activity
 * @param {TokenDocument|null} originToken
 * @param {TokenDocument} token
 */
export function shapesReach(region, activity, originToken, token, pos=committedPosition(token)) {
  const round = (templateOf(activity)?.type === "sphere") || (templateOf(activity)?.type === "circle");
  const center = tokenCenter(token, pos);
  // 14.370 : une forme « trou » (cases épargnées) ne prend personne — le cœur l'a déjà retirée de l'appartenance.
  return anyShapeTakes(region.shapes.map(s => s.toObject?.() ?? s).filter(s => !s.hole).map(shape => {
    const origin = originOfShapes(region, [shape], originToken);
    const sphere = (available && round) ? sphereAt(region, activity, origin) : null;
    const rect = rectOfShape(shape);
    const inShape = sphere ? insideSphere(sphere, token, pos) : (rect ? pointInRect(center, rect) : null);
    return { inShape, lineOfEffect: reachesFromPoint(origin, token, pos) };
  }));
}

/** La créature est-elle dans la sphère (et pas seulement dans le cylindre de la région) ? null sans sphère. */
export function insideSphere(sphere, token, pos=committedPosition(token)) {
  if ( !sphere || !token?.parent ) return null;
  return withinSphere(sphere, bodyBox(token, pos));
}

/** A token's box in pixels, feet to head (`depth`), at this position (its committed one by default). */
function bodyBox(token, pos=committedPosition(token)) {
  const grid = token.parent.grid;
  const pxPerUnit = grid.size / grid.distance;
  return {
    x0: pos.x, x1: pos.x + (Math.max(pos.width ?? 1, 0.5) * grid.sizeX),
    y0: pos.y, y1: pos.y + (Math.max(pos.height ?? 1, 0.5) * grid.sizeY),
    z0: (pos.elevation ?? 0) * pxPerUnit, z1: ((pos.elevation ?? 0) + ((pos.depth ?? 1) * grid.distance)) * pxPerUnit
  };
}

/**
 * Issue #380, step 1: the true Cone of an area, in pixels — the region's one core cone shape (point, direction, opening, length),
 * its point at the middle of the region's height band (the caster's mid-height, `regionElevationFor`). null when the activity's area
 * is not a Cone, when the region holds anything else than one cone shape (a rectangle drawn for it, several shapes), or without a band.
 * @param {RegionDocument} region
 * @param {Activity} activity
 * @param {TokenDocument|null} originToken
 * @returns {{x: number, y: number, z: number, rotation: number, angle: number, length: number}|null}
 */
export function coneOf(region, activity, originToken=null) {
  if ( !available || (templateOf(activity)?.type !== "cone") ) return null;
  const shapes = region.shapes.map(s => s.toObject?.() ?? s).filter(s => !s.hole);
  const shape = (shapes.length === 1) && (shapes[0].type === "cone") ? shapes[0] : null;
  if ( !shape || !(shape.radius > 0) || !(shape.angle > 0) ) return null;
  const { bottom, top } = region.elevation;
  if ( !Number.isFinite(bottom) || !Number.isFinite(top) ) return null;
  const origin = areaOriginOf(region, originToken);
  const scene = region.parent;
  const pxPerUnit = scene.grid.size / scene.grid.distance;
  // Issue #380 step 5: a tilted Cone keeps its tilt and its true opening in a flag (its drawing is widened); without it, level.
  const tilted = region.getFlag?.(MODULE_ID, CONE_FLAG) ?? null;
  const tilt = Number.isFinite(tilted?.tilt) ? tilted.tilt : 0;
  const angle = (tilt && Number.isFinite(tilted?.angle)) ? tilted.angle : shape.angle;
  return { x: shape.x, y: shape.y, z: origin.elevation * pxPerUnit, rotation: shape.rotation ?? 0, angle, length: shape.radius, tilt };
}

/**
 * Issue #380 step 5 (AOE-V11, AOE-V12): the tilt of a caster's Cone from its point (`apex`, pixels, at the caster's mid-height) toward
 * `point`: the token aimed there by its middle; else the ground there (or `elevation`, a ground given by the caller) plus the caster's
 * half-height, so that a Cone aimed at bare ground on the caster's own floor stays level.
 * @param {TokenDocument} caster
 * @param {{x: number, y: number}} apex
 * @param {{x: number, y: number}} point
 * @param {number|null} [elevation]
 * @returns {{tilt: number, held: boolean, aimed: number}}  Degrees; the aimed height (scene units).
 */
export function coneTiltToward(caster, apex, point, elevation=null, type="cone", width=null) {
  const scene = caster.parent;
  const pos = committedPosition(caster);
  const point0 = eyeElevation(caster, pos);
  const half = point0 - (pos.elevation ?? 0);
  const aim = aimAt(scene, point, pos.level ?? canvas?.level?.id ?? null);
  const aimed = (aim.onToken && (aim.token !== caster)) ? aim.z : ((Number.isFinite(elevation) ? elevation : aim.ground) + half);
  const flat = Math.hypot(point.x - apex.x, point.y - apex.y) / (scene.grid.size / scene.grid.distance);
  // Step 8b: a Line aimed at a creature its level band already takes stays level (`levelLineTakes`), whatever the caster's size.
  if ( (type === "line") && aim.onToken && (aim.token !== caster) ) {
    const feet = committedPosition(aim.token).elevation ?? 0;
    const caught = levelLineTakes({ elevation: pos.elevation ?? 0, height: 2 * half, width: width ?? scene.grid.distance },
      { bottom: feet, top: feet + (2 * (aim.z - feet)) });
    if ( caught ) return { tilt: 0, held: false, aimed };
  }
  return { ...areaTiltOf(type, aimed - point0, flat), aimed };
}

/**
 * Issue #380 step 8 (AOE-42, AOE-46): the true Line or Emanation of an area, as a test of a creature's box; null for any other area,
 * or without what it needs, and for a level Line (its drawing over its band decides, AOE-46). A tilted Line (step 8b): the region's one
 * line shape, from its start at the middle of the band (the caster's mid-height), as high as it is wide. An Emanation: within its size of the space of its creature, read from the
 * region (`emanationSpace`), which follows the creature, its size and its height.
 * @returns {{kind: "line"|"emanation", test: (box: object) => boolean, line?: object, around?: object, size?: number}|null}  With its
 *   shape in pixels: a Line's `line` (`withinLine`), an Emanation's `around` box and `size` (`withinEmanation`).
 */
export function volumeOf(region, activity) {
  if ( !available ) return null;
  const type = templateOf(activity)?.type;
  const scene = region.parent;
  const pxPerUnit = scene.grid.size / scene.grid.distance;
  if ( type === "line" ) {
    const shapes = region.shapes.map(s => s.toObject?.() ?? s).filter(s => !s.hole);
    const shape = (shapes.length === 1) && (shapes[0].type === "line") ? shapes[0] : null;
    const { bottom, top } = region.elevation;
    if ( !shape || !Number.isFinite(bottom) || !Number.isFinite(top) ) return null;
    // A level Line is its drawing over its band, nothing narrower (AOE-46): no test of its own. Only a tilted one is a true box:
    // its drawing is its shadow on the map (`lineDrawOf`, step 8b), its flag gives back its start, length and tilt.
    const { tilt=0, length=shape.length } = region.getFlag(MODULE_ID, LINE_FLAG) ?? {};
    if ( !tilt ) return null;
    const start = lineStartOf({ ...shape, tilt });
    const line = { ...start, z: ((bottom + top) / 2) * pxPerUnit, rotation: shape.rotation ?? 0, length, width: shape.width, tilt };
    return { kind: "line", line, test: box => withinLine(line, box) };
  }
  if ( type === "radius" ) {
    const size = areaOf(activity, scene, region.getFlag("dnd5e", "dimensions") ?? null)?.size;
    const around = (size > 0) ? emanationSpace(region, size, pxPerUnit) : null;
    return around ? { kind: "emanation", around, size: size * pxPerUnit, test: box => withinEmanation({ around, size: size * pxPerUnit }, box) } : null;
  }
  return null;
}

/**
 * Issue #380 step 8: the space an Emanation surrounds, read from the region itself, which the core moves with its creature (its shape's
 * `base`: the creature's footprint) and the engine raises with it (its band: feet − size to head + size). Read so, it is right while the
 * creature is still moving, when the region's events fire. null for any other shape.
 */
function emanationSpace(region, size, pxPerUnit) {
  const shapes = region.shapes.map(s => s.toObject?.() ?? s).filter(s => !s.hole);
  const base = (shapes.length === 1) && (shapes[0].type === "emanation") ? shapes[0].base : null;
  const { bottom, top } = region.elevation;
  if ( !base || !Number.isFinite(bottom) || !Number.isFinite(top) ) return null;
  let x0, y0, x1, y1;
  // A "token" base (dnd5e's attached Emanation): the token's footprint, x and y its top-left corner, width and height in grid spaces.
  if ( base.type === "token" ) {
    [x0, y0] = [base.x, base.y];
    [x1, y1] = [x0 + (base.width * region.parent.grid.sizeX), y0 + (base.height * region.parent.grid.sizeY)];
  }
  else if ( base.type === "ellipse" ) [x0, y0, x1, y1] = [base.x - base.radiusX, base.y - base.radiusY, base.x + base.radiusX, base.y + base.radiusY];
  else if ( Number.isFinite(base.width) ) {
    x0 = base.x - ((base.anchorX ?? 0) * base.width);
    y0 = base.y - ((base.anchorY ?? 0) * base.height);
    [x1, y1] = [x0 + base.width, y0 + base.height];
  }
  if ( !Number.isFinite(x0) ) return null;
  return { x0, y0, x1, y1, z0: (bottom + size) * pxPerUnit, z1: (top - size) * pxPerUnit };
}

/** Issue #380 step 8: is the creature in this true Line or Emanation? null without one. */
export function insideVolume(volume, token, pos=committedPosition(token)) {
  if ( !volume || !token?.parent ) return null;
  return volume.test(bodyBox(token, pos));
}

/** Is the creature in the true Cone (and not only in the region's flat drawing and band)? null without a cone. */
export function insideCone(cone, token, pos=committedPosition(token)) {
  if ( !cone || !token?.parent ) return null;
  return withinCone(cone, bodyBox(token, pos));
}

/**
 * Issue #380, step 2: does an area that lasts reach this creature — at `at` (a waypoint, a square crossed), else where it stands —
 * with the tests made when it appeared (`readActivityRegion`): its true ball, Cone, Line or Emanation (step 8), and no floor or ceiling between its point of
 * origin and the creature. true for a region that is not an activity's area, or without what the tests need. Made for the creature
 * the area acts on only: two uuid lookups, one shape test and one surface test per call.
 * @param {RegionDocument} region
 * @param {TokenDocument} token
 * @param {object|null} [at]  A position of the token (x, y, elevation…); its missing fields are the committed position's.
 * @returns {boolean}
 */
export function areaReachesAt(region, token, at=null) {
  if ( !available || !token?.parent || !region?.parent ) return true;
  const activityUuid = region.getFlag("dnd5e", "activity");
  const activity = activityUuid ? fromUuidSync(activityUuid, { strict: false }) : null;
  if ( !activity ) return true;
  const originUuid = region.getFlag("dnd5e", "origin");
  const originToken = originUuid ? fromUuidSync(originUuid, { strict: false }) : null;
  const given = at ? Object.fromEntries(Object.entries(at).filter(([, v]) => v !== undefined)) : {};
  const pos = { ...committedPosition(token), ...given };
  // §286: the `count` templates of one cast in one region — each its own origin (as at placement).
  const shapes = region.shapes.filter(s => !s.hole).length;
  if ( ((Number(activity.target?.template?.count) || 1) > 1) && (shapes > 1) ) {
    const r = shapesReach(region, activity, originToken, token, pos);
    return (r.inVolume !== false) && (r.lineOfEffect !== false);
  }
  const sphere = sphereOf(region, activity, originToken);
  const inVolume = sphere ? insideSphere(sphere, token, pos)
    : (insideCone(coneOf(region, activity, originToken), token, pos) ?? insideVolume(volumeOf(region, activity), token, pos));
  return (inVolume !== false) && (reachesFromPoint(areaOriginOf(region, originToken), token, pos) !== false);
}

/**
 * La zone atteint-elle cette créature : aucune surface (plancher, plafond) entre son point
 * d'origine et les yeux de la créature ? null si on ne peut pas le dire (en veille, sans origine).
 * @param {{x: number, y: number, elevation: number}|null} origin
 * @param {TokenDocument} token
 * @returns {boolean|null}
 */
export function reachesFromPoint(origin, token, pos=committedPosition(token)) {
  if ( !available || !origin || !token?.parent || (typeof token.parent.testSurfaceCollision !== "function") ) return null;
  // §589: a creature buried in the ground is out of reach of an area whose origin is above that ground (RAW: total cover).
  if ( isBuried(token, pos) && ((origin.elevation ?? 0) >= groundUnder(token, pos) - 1e-6) ) return false;
  const c = tokenCenter(token, pos);
  const eyes = { x: c.x, y: c.y, elevation: eyeElevation(token, pos) };
  return token.parent.testSurfaceCollision(origin, eyes, { type: "move", mode: "any" }) !== true;
}

/** Issue #380 step 9: the region flag of an area across levels, `{ from }` — the level it was placed on before it spread. Nothing
 * writes it yet: `areaWallCut` is only forced on by the bench's agreement proof (`zone-murs-accord`) until the spread lands. */
export const CROSS_FLAG = "crossLevels";

/**
 * Issue #380 step 9 (AOE-V21): the walls cut this area away from this creature — the core's own one-level cut, made by the engine for
 * an area across levels. As the core does (region.mjs:1129-1150, token.mjs:3280): from each shape's origin (its point source) to each
 * of the creature's containment points inside the area's drawing, a "move" ray through the move backend, with the walls' thresholds;
 * the creature is reached when one such point is. Walls belong to a level and stand over its band: each ray is tested in each level
 * the area meets, over the stretch where its height lies in that level's band (`levelSpans`), from the area's origin height to the
 * creature's mid-height. false for an area on one level (the core cut it already) or without what it needs.
 * @param {RegionDocument} region
 * @param {TokenDocument} token
 * @param {object} [pos]  Its position, committed by default.
 * @param {{force?: boolean}} [options]  `force`: test an area on one level too (the bench's agreement proof).
 */
export function areaWallCut(region, token, pos=committedPosition(token), { force=false }={}) {
  if ( !available || (!region?.getFlag?.(MODULE_ID, CROSS_FLAG) && !force) ) return false;
  const scene = region.parent;
  const backend = CONFIG.Canvas.polygonBackends.move;
  const levels = [...region.levels].map(id => scene.levels.get(id)).filter(Boolean);
  if ( !levels.length ) levels.push(...[scene.levels.get(pos.level ?? token._source.level)].filter(Boolean));
  const bands = levels.map(l => ({ id: l.id, level: l, bottom: l.elevation.bottom ?? -Infinity, top: l.elevation.top ?? Infinity }));
  // The area's own origin height (its band's middle when finite); no caster is given: the tested creature is not one.
  const z0 = areaOriginOf(region, null)?.elevation ?? 0;
  const origins = region.shapes.filter(s => !s.hole).map(s => s.origin).filter(Boolean);
  const points = token.getContainmentTestPoints(pos);
  // The core's containment points carry no height: the creature's mid-height (its movement origin, token.mjs:3292).
  const z1 = token.getMovementOrigin(pos).elevation;
  if ( !origins.length || !points.length || !bands.length ) return false;
  const clear = (o, p) => levelSpans(z0, z1, bands).every(({ id, tMin, tMax }) => !backend.testCollision({ x: o.x, y: o.y },
    { x: p.x, y: p.y }, { type: "move", mode: "any", level: scene.levels.get(id), useThreshold: true, tMin, tMax }));
  // One point both in the drawing (the region's own polygons, as testInsideRegion reads them) and clear of walls, as for the core.
  return !points.some(p => region.polygonTree?.testPoint?.(p, 0.75) && origins.some(o => clear(o, p)));
}
