/**
 * Issue #380 (plan 1, aim frames): who an area being aimed would take at this instant, by the very tests it makes when it acts. The
 * region is not there yet: its creation data gets the band and level creation gives it (`areaBandFor`, the code of
 * runtime/movement/space.mjs's `onTemplateData`), then a throwaway RegionDocument is built in memory — never saved, never added to
 * `scene.regions`, so the core's region events and token memberships (TokenDocument#_identifyRegions walks `scene.regions`,
 * client/documents/token.mjs:2205) never see it. It is unrestricted: the walls are cut by the engine's own cut forced on
 * (`areaWallCut`, which takes the core's one-level cut's creatures: scenario `zone-murs-accord`).
 */

import { aimedPlacementFor, elevationSliceFor, areaReachesAt, areaWallCut, areaOriginOf, isSpaceAvailable, CROSS_FLAG } from "../movement/space.mjs";
import { levelsCrossed } from "../../core/movement/space.mjs";
import { cellsOf } from "../../core/areas/area-cells.mjs";
import { isInstantaneous } from "./areas.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { committedPosition, usageTokenOf } from "../turn/turn.mjs";
import { cannotBeStruck } from "../movement/bodies.mjs";

/** A band already set by whoever built the data (the engine's tilted Cone or Line). */
const hasBand = data => !!data.elevation && (((data.elevation.bottom ?? null) !== null) || ((data.elevation.top ?? null) !== null));

/**
 * The band and level an area gets at creation (#380 step 4: from what is aimed, else the caster's band). `elsewhere: false` when the
 * area may not go to another level than the one shown (the engine's own placements cannot be held).
 * @returns {{aimed: object|null, slice: {bottom: number, top: number}|null}|null}  null: the band is already set.
 */
export function areaBandFor(activity, data, { scene, shown=null, originToken=null, elsewhere=true }) {
  if ( hasBand(data) ) return null;
  const dimensions = data.flags?.dnd5e?.dimensions ?? null;
  let aimed = aimedPlacementFor(activity, { scene, shapes: data.shapes, dimensions, shownLevel: data.levels?.[0] ?? shown });
  if ( aimed?.level && shown && (aimed.level !== shown) && !elsewhere ) aimed = null;
  return { aimed, slice: aimed?.slice ?? elevationSliceFor(activity, { scene, originToken, dimensions }) };
}

/**
 * Issue #380 step 9a, amended: the levels an instantaneous area, not attached to a creature, really reaches. Its band may meet several
 * levels (`levelsCrossed`); another level than the one it is placed on is reached when, for some grid square whose centre lies in its
 * drawing, the point just past that level's bound (its floor when above the area's origin, its ceiling when below) is reached from the
 * area's point of origin with no surface in between (rule (a)): a full floor keeps a Fireball under it, a balcony's edge or a hole lets
 * it through. Decided once, at creation: a floor changed afterwards is not followed. When it spreads, `data` becomes an unrestricted
 * region on those levels, flagged with the level it was placed on, and the engine cuts it by walls (`areaWallCut`): the core cuts a
 * restricted region on one level only (client/documents/region.mjs:1098-1107). A lasting area or one attached to a token never
 * spreads: the core's region events drive it, on its own level. Writes into `data`; true when it spread.
 * @param {Activity} activity
 * @param {object} data  Region creation data, its band already set.
 * @param {Scene} scene
 */
export function spreadAcrossLevels(activity, data, scene) {
  if ( !isSpaceAvailable() || !(scene?.levels?.size > 1) || !isInstantaneous(activity) || data.attachment?.token || stays(activity) ) return false;
  const band = data.elevation;
  const levels = scene.levels.map(l => ({ id: l.id, bottom: l.elevation.bottom ?? -Infinity, top: l.elevation.top ?? Infinity }));
  const from = data.levels?.[0] ?? canvas?.level?.id ?? null;
  const others = levelsCrossed(band, levels).filter(id => id !== from);
  if ( !from || !others.length ) return false;
  const { _id, ...rest } = data;
  const region = new CONFIG.Region.documentClass({ ...rest, name: rest.name ?? "area", restriction: { enabled: false, type: "move" } },
    { parent: scene });
  const origin = areaOriginOf(region, null);
  if ( !origin ) return false;
  const grid = scene.grid;
  const [i0, j0, i1, j1] = grid.getOffsetRange(region.bounds);
  const squares = cellsOf({ i0, j0, i1: i1 - 1, j1: j1 - 1 }, offset => grid.getCenterPoint(offset), p => !!region.polygonTree?.testPoint?.(p));
  // Just past the level's bound, a thousandth of a grid unit: a floor exactly there is crossed by the ray.
  const margin = grid.distance / 1000;
  const reached = others.filter(id => {
    const level = levels.find(l => l.id === id);
    const z = (level.bottom >= origin.elevation) ? Math.max(level.bottom, band.bottom) + margin : Math.min(level.top, band.top) - margin;
    return squares.some(p => scene.testSurfaceCollision(origin, { x: p.x, y: p.y, elevation: z }, { type: "move", mode: "any" }) !== true);
  });
  if ( !reached.length ) return false;
  data.levels = [from, ...reached];
  data.restriction = { ...(data.restriction ?? {}), enabled: false };
  foundry.utils.setProperty(data, `flags.${MODULE_ID}.${CROSS_FLAG}`, { from });
  return true;
}

/**
 * An instantaneous area that still stays on the map, or that dnd5e gives region behaviors: the engine keeps it as a lasting area
 * (runtime/engine/engine-areas.mjs: `scatter`, oil on the ground, `zoneLasts`), or the core's region events drive it (dnd5e's
 * `placeTemplateBehaviors` from `activity.applicableBehaviors`). Those read the region's tokens without the engine's wall cut, so
 * such an area never spreads.
 */
function stays(activity) {
  const entry = contentOf(activity?.item).entry ?? {};
  return (entry.scatter === true) || (entry.flammable?.ground === true) || !!entry.zoneLasts || !!activity?.applicableBehaviors?.length;
}

/** The creation data of dnd5e's placement of `activity`, from its preview's source (template-placement.mjs:131-165). */
export function placementData(activity, source) {
  const level = source.levels?.[0] ?? canvas?.level?.id ?? null;
  return { shapes: source.shapes, ...(level ? { levels: [level] } : {}), attachment: source.attachment,
    flags: { dnd5e: { activity: activity.uuid, item: activity.item?.uuid, origin: usageTokenOf(activity)?.uuid } } };
}

/**
 * The creatures the area of `activity` with these creation data would hold now: in its drawing and band, not cut away by a wall, and
 * reached by its true shape past floors (`areaReachesAt`). Sides, the caster's choices and defeated creatures are judged when it acts.
 * @param {Activity} activity
 * @param {object} data  Region creation data, as the area will be created.
 * @param {Scene} scene
 * @param {{region?: RegionDocument}} [aimed]  Given the area as `aimedRegion` makes it.
 * @returns {TokenDocument[]}
 */
export function wouldTake(activity, data, scene, { region=aimedRegion(activity, data, scene) }={}) {
  return scene.tokens.filter(t => {
    if ( !t.actor || cannotBeStruck(t) ) return false;
    const pos = committedPosition(t);
    return t.testInsideRegion(region, pos) && !areaWallCut(region, t, pos, { force: true }) && areaReachesAt(region, t);
  });
}

/**
 * The area of `activity` as it would be created from these data, never saved: its band, its levels and its spread decided as at
 * creation, unrestricted (the engine's wall cut stands in for the core's). The heights display draws it while it is aimed.
 * @param {Activity} activity
 * @param {object} data  Region creation data.
 * @param {Scene} scene
 * @returns {RegionDocument}
 */
export function aimedRegion(activity, data, scene) {
  const { _id, ...rest } = foundry.utils.deepClone(data);
  const band = areaBandFor(activity, rest, { scene, shown: canvas?.level?.id ?? null, originToken: usageTokenOf(activity) });
  if ( band?.aimed?.level ) rest.levels = [band.aimed.level];
  if ( band?.slice ) rest.elevation = band.slice;
  // As at creation: an area that spreads takes the creatures of the levels it reaches (`spreadAcrossLevels`).
  if ( rest.elevation ) spreadAcrossLevels(activity, rest, scene);
  rest.restriction = { enabled: false, type: "move" };
  rest.name ??= activity.item?.name ?? "area";
  return new CONFIG.Region.documentClass(rest, { parent: scene });
}
