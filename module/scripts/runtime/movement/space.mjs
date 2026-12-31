/**
 * Space in three dimensions at work (SPEC §14.2, P2): the world setting "Elevation and
 * volumes", the self-check of the core's API at `ready`, and the elevation slice given to
 * spell areas **when placed**, in the creation data that dnd5e submits to the hook
 * `dnd5e.createMeasuredTemplate` (canvas/template-placement.mjs:172) — on the client that places the
 * template, player included: the region is born with its height, nobody has to rewrite it.
 *
 * The 3D distances (adapter/turn/turn.mjs) depend on no setting: without elevation, nothing
 * changes. This setting holds the slice of the areas and the line of effect through the surfaces.
 */

import { MODULE_ID } from "../../constants.mjs";
import { checkSpaceApi, setSpaceAvailable, isSpaceAvailable, elevationSliceFor } from "../../adapter/movement/space.mjs";
import { usageTokenOf, committedPosition } from "../../adapter/turn/turn.mjs";
import { areaBandFor, spreadAcrossLevels } from "../../adapter/areas/area-preview.mjs";
import { registerAllySpace } from "./ally-space.mjs";
import { route } from "../router.mjs";
import { holdPlacement, handPlacement, dropPlacement } from "../areas/placed-first.mjs";
import { log, loc } from "../shared.mjs";

export const VOLUMES_SETTING = "volumes";

function refresh() {
  setSpaceAvailable(game.settings.get(MODULE_ID, VOLUMES_SETTING) && !checkSpaceApi().length);
}

/**
 * dnd5e is about to create an activity's regions: each gets its height band. #380 step 4: an area cast at a point takes its band and
 * its level from what is aimed at (AOE-21, AOE-40 to AOE-44); any other keeps the caster's band and level. Aimed at another level than
 * the one shown (a courtyard past a balcony), the creation is held: the view switches to that level first (`createOnLevel`).
 */
function onTemplateData(activity, regionData) {
  if ( !isSpaceAvailable() || !canvas?.scene ) return;
  // #532: an area placed before its use was paid got its band and its level when its place was chosen.
  if ( regionData.some(d => d?.flags?.[MODULE_ID]?.placedFirst) ) return;
  const originToken = usageTokenOf(activity);
  const shown = canvas.level?.id ?? null;
  // Areas the engine creates itself (a storm's bolt) cannot be held: aimed elsewhere, they stay on the level shown.
  const holdable = !regionData.some(d => d?.flags?.[MODULE_ID]?.enginePlaced);
  let elsewhere = null;
  for ( const data of regionData ) {
    // The same band and level as the aim frames' (adapter/areas/area-preview.mjs).
    const band = areaBandFor(activity, data, { scene: canvas.scene, shown, originToken, elsewhere: holdable });
    if ( !band ) continue;
    const { aimed, slice } = band;
    if ( aimed?.level && shown && (aimed.level !== shown) ) elsewhere = aimed.level;
    if ( aimed?.level ) data.levels = [aimed.level];
    if ( !slice ) continue;
    data.elevation = slice;
    log(`area of ${activity.item?.name ?? activity.name}: elevation slice ${slice.bottom} -> ${slice.top} ${canvas.scene.grid.units}${aimed ? ` (aimed, level ${aimed.level})` : ""}`);
  }
  if ( activity.range?.units === "self" ) warnOtherLevel(activity, originToken);
  if ( !elsewhere ) return void spreadAll(activity, regionData);
  holdPlacement(activity);   // #532: placed before the use is paid — the wait goes on while the view switches
  createOnLevel(activity, foundry.utils.deepClone(regionData), elsewhere, originToken).catch(err => { dropPlacement(activity); log("area on the aimed level not created", err); });
  return false;
}

/**
 * AOE-V05: the core cuts a region by walls only for a level being viewed, and leaves it empty otherwise
 * (client/documents/region.mjs:389-391, 1098-1107). The placing user's view switches to the aimed level, then the area is created
 * there, as dnd5e would have (template-placement.mjs:175-187). If the view cannot switch, the area stays on the level shown at the
 * caster's height, and the user is told: never an empty area.
 */
async function createOnLevel(activity, data, level, originToken) {
  const shown = canvas.level?.id ?? null;
  await canvas.scene.view({ level }).catch(err => log("area: the view could not switch to the aimed level", err));
  if ( canvas.level?.id !== level ) {
    for ( const d of data ) {
      d.levels = shown ? [shown] : [];
      d.elevation = elevationSliceFor(activity, { scene: canvas.scene, originToken, dimensions: d.flags?.dnd5e?.dimensions ?? null }) ?? d.elevation;
    }
    ui.notifications.warn(loc("Zone.NiveauNonAffiche", { item: activity.item?.name ?? activity.name }));
  }
  spreadAll(activity, data);
  // #532: an area placed before its use is paid is created once it is (runtime/areas/placed-first.mjs).
  if ( handPlacement(activity, data) ) return;
  const created = await canvas.scene.createEmbeddedDocuments("Region", data);
  log(`area of ${activity.item?.name ?? activity.name}: created on level ${created[0]?.levels?.first?.() ?? "?"}`);
  Hooks.callAll("dnd5e.postCreateMeasuredTemplate", activity, created);
}

/** Issue #380 step 9a, amended: an instantaneous area that reaches another level spreads onto it (`spreadAcrossLevels`). */
function spreadAll(activity, regionData) {
  for ( const data of regionData ) {
    if ( data?.elevation && spreadAcrossLevels(activity, data, canvas.scene) ) {
      log(`area of ${activity.item?.name ?? activity.name}: across levels ${data.levels.join(", ")}`);
    }
  }
}

/** AOE-V10: an area that starts from its caster stays on the caster's level; aimed at a token of another level, the user is told. */
function warnOtherLevel(activity, caster) {
  const aimed = canvas.tokens?.hover?.document ?? null;
  const from = caster ? committedPosition(caster).level : null;
  if ( !aimed || !from || (aimed === caster) || (committedPosition(aimed).level ?? from) === from ) return;
  const text = loc("Zone.AutreNiveau", { item: activity.item?.name ?? activity.name, name: aimed.name });
  ui.notifications.warn(text);
  log(`area of ${activity.item?.name ?? activity.name}: aimed at ${aimed.name} on another level, stays on the caster's`);
}

export function registerSpace() {
  registerAllySpace();   // MOV-170: the ally-space setting lives with the movement rules
  game.settings.register(MODULE_ID, VOLUMES_SETTING, {
    name: `DND5ECOMBAT.Reglage.${VOLUMES_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${VOLUMES_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true, onChange: refresh
  });

  route("dnd5e.createMeasuredTemplate", onTemplateData, { cancellable: true, label: "area: elevation slice not set" });

  // Core 14.368 trap (seen in play on 2026-09-23): `RegionDocument#segmentizeMovementPath` reads the
  // private field `#polygonTree` (client/documents/region.mjs, #testSamples) without going through the accessor that
  // builds it; a PURE elevation change of a token (without x/y) then crashes with "Cannot read properties
  // of undefined (reading 'testPoint')" as long as nothing has read `region.polygonTree`. We read it for every
  // region of the displayed scene — it is a cache, not a patch.
  const warm = () => { for ( const r of canvas?.scene?.regions ?? [] ) r.polygonTree; };
  for ( const hook of ["canvasReady", "createRegion", "updateRegion"] ) route(hook, warm, { label: "regions: polygons not prepared" });

  route("ready", () => {
    const missing = checkSpaceApi();
    if ( missing.length ) {
      console.warn(`${MODULE_ID} | elevation and volumes out of service: core API missing (${missing.join(", ")})`);
      if ( game.user.isGM ) ui.notifications.warn(game.i18n.format("DND5ECOMBAT.VolumesHorsService", { missing: missing.join(", ") }));
    }
    refresh();
    log(`elevation and volumes: ${game.settings.get(MODULE_ID, VOLUMES_SETTING) ? (missing.length ? "out of service" : "in service") : "disabled (setting)"}`);
  }, { label: "space: API check" });
}
