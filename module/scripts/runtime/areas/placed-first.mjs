/**
 * Issue #532 (owner's decision of 2026-12-30): an area dnd5e places with the mouse — a Sphere at a point, several Cubes, a template
 * the content supplies — is placed BEFORE its use is paid. dnd5e pays first (slot, uses, Concentration swapped, card) and only
 * then places the template (`Activity#use` → `_finalizeUsage` → `#placeTemplate`, documents/activity/mixin.mjs): Escape during that
 * placement left everything spent and the Concentration already held ended.
 *
 *  1. The interface (ui/area-first.mjs) suspends the use and calls `placeFirst`: dnd5e's own placement
 *     (`TemplatePlacement.fromActivity`, canvas/template-placement.mjs) with its snapping, its count of shapes and its hooks. The
 *     region data dnd5e is about to create is caught at `dnd5e.createMeasuredTemplate`, after the engine's own listeners (range and
 *     clear path, §190 / §411; height band and level, #380): nothing is created. Those listeners, when they refuse the place to
 *     ask or to switch the view, hold the wait (`holdPlacement`), then hand the data over (`handPlacement`) or open the placement
 *     again (`reopenPlacement`) instead of creating the region themselves.
 *  2. `castPlaced` relaunches the use without the « Place Measured Template » box, the data in
 *     `usageConfig["dnd5e-combat"].placed`: legality, gates and payment follow as for any use.
 *  3. `dnd5e.postUseActivity`: the use is paid — `dnd5e.createMeasuredTemplate` is emitted once more with the data marked
 *     `placedFirst` (the listeners after the engine's had not seen it), the regions are created, and
 *     `dnd5e.postCreateMeasuredTemplate` is emitted as dnd5e does (`placedRegions`, which a listener that needs the regions can await).
 *
 * On the client of whoever uses the activity, player included.
 */

import { MODULE_ID } from "../../constants.mjs";
import { createPlacementDesk } from "../../core/areas/placed-first.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";

const desk = createPlacementDesk();

/** The regions being created for a paid use, by its configuration. */
const creating = new WeakMap();

/**
 * Opens dnd5e's placement for `subject` (the activity as the use will scale it) and waits for the place chosen.
 * @param {Activity} subject
 * @returns {Promise<{scene: string, regions: object[]}|{takenOver: true}|null>}  The data of the regions to create once the use is
 *   paid; null when the placement is given up; `takenOver` when a listener took the placement over (nothing to create).
 */
export async function placeFirst(subject) {
  const scene = canvas.scene?.id ?? null;
  const result = await desk.wait(subject.uuid, () => dnd5e.canvas.TemplatePlacement.fromActivity(subject)
    .catch(err => { log(`area of ${subject.item?.name ?? subject.name}: placement failed`, err); }));
  return result?.value ? { scene, regions: result.value } : result;
}

/** A listener refuses the place chosen and will come back (a question, a view to switch). false when no use waits for it. */
export function holdPlacement(activity) {
  return desk.hold(activity?.uuid);
}

/** The data of the regions, in place of their creation. false when no use waits: the caller creates them as before. */
export function handPlacement(activity, regionData) {
  return desk.hand(activity?.uuid, foundry.utils.deepClone(regionData));
}

/** The place is given up at a listener's question: the placement opens again. false when no use waits. */
export function reopenPlacement(activity) {
  return desk.reopen(activity?.uuid);
}

/** The listener that held the place failed: the use that waits is given up, nothing stays suspended. */
export function dropPlacement(activity) {
  return desk.drop(activity?.uuid);
}

/**
 * Intent « cast with the area placed there »: the use restarts without the « Place Measured Template » box and without a window
 * (the level was chosen before the placement).
 * @param {Activity} activity
 * @param {[object, object, object]} usage  Use, dialog and message configurations received.
 * @param {{scene: string, regions: object[]}|null} placed  null: nothing to create (the box unticked, a placement taken over).
 * @returns {Promise<boolean>}  true if the activity was launched.
 */
export async function castPlaced(activity, [config, dialog, message]=[], placed=null) {
  const use = { ...(config ?? {}), create: { ...(config?.create ?? {}), measuredTemplate: false },
    [MODULE_ID]: { ...(config?.[MODULE_ID] ?? {}), placed: placed ?? { regions: [] } } };
  return !!(await relaunchUse(activity, use, { ...(dialog ?? {}), configure: false }, message));
}

async function create(activity, placed) {
  const scene = game.scenes.get(placed.scene) ?? canvas.scene;
  const data = placed.regions.map(d => foundry.utils.mergeObject(d, { [`flags.${MODULE_ID}.placedFirst`]: true }, { inplace: false }));
  // dnd5e's hook once more, marked: the listeners that come after the engine's did not see the place chosen (the engine kept it), and
  // may still change the data or refuse the area, as they could before dnd5e created it. The engine's own listeners let it through.
  if ( Hooks.call("dnd5e.createMeasuredTemplate", activity, data) === false ) {
    log(`area of ${activity.item?.name ?? activity.name}: refused by a listener once the use was paid, not created`);
    return [];
  }
  const regions = await scene.createEmbeddedDocuments("Region", data);
  log(`area of ${activity.item?.name ?? activity.name}: placed before the use, created once paid (${regions.length} region(s))`);
  Hooks.callAll("dnd5e.postCreateMeasuredTemplate", activity, regions);
  return regions;
}

/**
 * The regions of a paid use whose area was placed first — created at the first call, the same promise afterwards. A listener of
 * `dnd5e.postUseActivity` that reads the area (a storm's cloud) awaits it, whatever its place in the order of the listeners.
 * @param {Activity} activity
 * @param {object} usageConfig
 * @returns {Promise<RegionDocument[]>}
 */
export function placedRegions(activity, usageConfig) {
  const placed = usageConfig?.[MODULE_ID]?.placed;
  if ( !placed?.regions?.length ) return Promise.resolve([]);
  if ( !creating.has(usageConfig) ) {
    creating.set(usageConfig, create(activity, placed).catch(err => {
      log(`area of ${activity.item?.name ?? activity.name}: placed before the use, not created`, err);
      ui.notifications.warn(loc("Zone.NonCreee", { item: activity.item?.name ?? activity.name }));
      return [];
    }));
  }
  return creating.get(usageConfig);
}

/** dnd5e's placement really opens for a use that waits: no listener took it over. */
function onPlacementOpens(activity) {
  desk.began(activity?.uuid);
}

/** The place is chosen and the engine's listeners let it through: kept for after the payment, nothing is created now. */
function onRegionData(activity, regionData) {
  if ( (regionData ?? []).some(d => d?.flags?.[MODULE_ID]?.enginePlaced || d?.flags?.[MODULE_ID]?.placedFirst) ) return;
  if ( handPlacement(activity, regionData) ) return false;
}

function onPostUse(activity, usageConfig, results) {
  if ( results ) placedRegions(activity, usageConfig);
}

/** Registered after every other listener of dnd5e's placement hooks: it takes what they let through. */
export function registerPlacedFirst() {
  route("dnd5e.preCreateMeasuredTemplate", onPlacementOpens, { label: "area placed first: placement not noted" });
  route("dnd5e.createMeasuredTemplate", onRegionData, { cancellable: true, label: "area placed first: place not kept" });
  route("dnd5e.postUseActivity", onPostUse, { label: "area placed first: regions not created" });
}
