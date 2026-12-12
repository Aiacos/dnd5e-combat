/**
 * Issue #380 (plan 1, aim frames): who an area being aimed would take at this instant, by the very tests it makes when it acts. The
 * region is not there yet: its creation data gets the band and level creation gives it (`areaBandFor`, the code of
 * runtime/movement/space.mjs's `onTemplateData`), then a throwaway RegionDocument is built in memory — never saved, never added to
 * `scene.regions`, so the core's region events and token memberships (TokenDocument#_identifyRegions walks `scene.regions`,
 * client/documents/token.mjs:2205) never see it. It is unrestricted: the walls are cut by the engine's own cut forced on
 * (`areaWallCut`, which takes the core's one-level cut's creatures: scenario `zone-murs-accord`).
 */

import { aimedPlacementFor, elevationSliceFor, areaReachesAt, areaWallCut } from "../movement/space.mjs";
import { committedPosition, usageTokenOf } from "../turn/turn.mjs";
import { isObjectToken } from "../movement/bodies.mjs";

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
 * @returns {TokenDocument[]}
 */
export function wouldTake(activity, data, scene) {
  const { _id, ...rest } = foundry.utils.deepClone(data);
  const band = areaBandFor(activity, rest, { scene, shown: canvas?.level?.id ?? null, originToken: usageTokenOf(activity) });
  if ( band?.aimed?.level ) rest.levels = [band.aimed.level];
  if ( band?.slice ) rest.elevation = band.slice;
  rest.restriction = { enabled: false, type: "move" };
  rest.name ??= activity.item?.name ?? "area";
  const region = new CONFIG.Region.documentClass(rest, { parent: scene });
  return scene.tokens.filter(t => {
    if ( !t.actor || isObjectToken(t) ) return false;
    const pos = committedPosition(t);
    return t.testInsideRegion(region, pos) && !areaWallCut(region, t, pos, { force: true }) && areaReachesAt(region, t);
  });
}
