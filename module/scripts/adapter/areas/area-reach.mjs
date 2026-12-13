/**
 * Issue #416, step H2: why an area does or does not reach a token, told from the very tests the area makes when it acts
 * (runtime/areas/areas.mjs `inArea`: the core's region membership, then `areaReachesAt`). Nothing is recomputed here: each reason is
 * the answer of one of those tests. Reads only; called while the "Show area heights" key is held (ui/area-heights.mjs).
 */

import { isInside } from "./areas.mjs";
import { areaReachesAt, areaOriginOf, sphereOf, coneOf, insideSphere, insideCone, volumeOf, insideVolume, shapesReach, reachesFromPoint,
  areaWallCut } from "../movement/space.mjs";
import { committedPosition } from "../turn/turn.mjs";

/**
 * The reason for one token and one area: "reached", "above", "below", "outsideBall", "outsideCone", "outsideLine", "outsideEmanation",
 * "floor", "wall"; null when the token
 * is not in the area's drawing at all (another place, another level), so it gets no mark.
 * @param {RegionDocument} region  An area placed from an activity.
 * @param {TokenDocument} token
 * @param {{aimed?: boolean}} [options]  The area being aimed (`aimedRegion`): cut by walls as when it is created.
 * @returns {string|null}
 */
export function reachReason(region, token, { aimed=false }={}) {
  const pos = committedPosition(token);
  if ( !isInside(token, region, pos) ) {
    // The core's membership refused it: in the drawing but out of the band, or out of the drawing. Asked again with the feet
    // put on the band's floor (its top when the band is open below), the same test tells the two apart.
    const { bottom, top } = region.elevation;
    const floor = Number.isFinite(bottom) ? bottom : (Number.isFinite(top) ? top - (pos.depth ?? 1) * region.parent.grid.distance : null);
    if ( (floor === null) || !isInside(token, region, { ...pos, elevation: floor }) ) return null;
    return (Number.isFinite(top) && ((pos.elevation ?? 0) >= top)) ? "above" : "below";
  }
  // Issue #380 step 9a: an area across levels is cut by walls by the engine, as when it acts (false for any other area).
  if ( areaWallCut(region, token, pos, { force: aimed }) ) return "wall";
  if ( areaReachesAt(region, token) ) return "reached";
  // The true shape or a surface stopped it: which one, from the same exports `areaReachesAt` calls.
  const read = key => { const uuid = region.getFlag("dnd5e", key); return uuid ? fromUuidSync(uuid, { strict: false }) : null; };
  const activity = read("activity");
  const origin = read("origin");
  if ( !activity ) return "reached";
  const several = ((Number(activity.target?.template?.count) || 1) > 1) && (region.shapes.filter(s => !s.hole).length > 1);
  const ball = sphereOf(region, activity, origin);
  if ( several ) return (shapesReach(region, activity, origin, token, pos).inVolume === false) ? (ball ? "outsideBall" : "outsideCone") : "floor";
  if ( ball && (insideSphere(ball, token, pos) === false) ) return "outsideBall";
  if ( !ball && (insideCone(coneOf(region, activity, origin), token, pos) === false) ) return "outsideCone";
  // Issue #380 step 8b: out of a tilted Line or an Emanation, by the very test the area makes.
  const volume = ball ? null : volumeOf(region, activity);
  if ( insideVolume(volume, token, pos) === false ) return (volume.kind === "line") ? "outsideLine" : "outsideEmanation";
  return (reachesFromPoint(areaOriginOf(region, origin), token, pos) === false) ? "floor" : "reached";
}
