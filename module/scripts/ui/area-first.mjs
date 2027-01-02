/**
 * Issue #532 (owner's decision of 2026-12-30): a cast given up before it is applied costs nothing. The interface's side of the areas
 * dnd5e places with the mouse (a Sphere at a point, several Cubes, a template the content supplies): the level first (dnd5e's use
 * window, without casting), then dnd5e's own placement, and only then the use — paid once the place is chosen
 * (runtime/areas/placed-first.mjs). Escape or a right click during the placement: nothing was used, nothing was spent, the
 * Concentration already held is untouched.
 *
 * Its own listener of `dnd5e.preUseActivity`, registered right after « the use without a window » (runtime/engine/usage.mjs, §68):
 * the slot is fixed and dnd5e's window is already skipped where it has nothing to ask, as for any other use. So it comes after the
 * aims the engine draws itself (ui/pointer.mjs: a Cone or a Line from its caster §59, a wall §162, a zone to move §16.14, a target)
 * and BEFORE the legality check and the gates (Counterspell): nobody reacts to a spell whose place is not chosen yet. Not for a
 * caller that confirms outright (connector, scenarios): dnd5e's placement then follows the payment, as before.
 *
 * An area on its user (§47: Arms of Hadar, Spirit Guardians) has no place to choose. With the setting `selfAreaShown` it is shown where
 * it will be, with the aim frames around the creatures it would take, at the same moment: a click uses the activity, Escape or a right
 * click gives it up. The engine still places it after the card (runtime/areas/self-area.mjs).
 */

import { MODULE_ID } from "../constants.mjs";
import { placesFirst, showsFirst } from "../core/areas/placed-first.mjs";
import { selfAreaOf, selfAreaRegionData, teleportAreaOf } from "../adapter/areas/self-area.mjs";
import { suppliesTemplate, withTemplate } from "../adapter/areas/template.mjs";
import { carriedLightOf } from "../adapter/vision/carried-lights.mjs";
import { summonZoneCarrier } from "../adapter/summons/summon-source.mjs";
import { placeFirst, castPlaced } from "../runtime/areas/placed-first.mjs";
import { placesOnSelf, castShown } from "../runtime/areas/self-area.mjs";
import { lineDashOf } from "../runtime/engine/actions.mjs";
import { groundPlacedOnUse } from "../runtime/items/scatter.mjs";
import { holdUsage, endUsage } from "../runtime/engine/lifecycle.mjs";
import { route } from "../runtime/router.mjs";
import { loc, log } from "../runtime/shared.mjs";
import { startAimFrames, stopAimFrames } from "./area-aim-frames.mjs";

/** World setting, off by default: an area on its user is shown before the use is paid. */
const SHOWN_SETTING = "selfAreaShown";

/**
 * What the mouse lends (ui/pointer.mjs): `launch`, one intention at a time; `clear`, an aim in progress is dropped; `aside`, the
 * engine's mouse leaves the clicks of a placement to the core (a player keeps the token layer: the click would also move or attack).
 */
let tools = { launch: fn => fn(), clear: () => {}, aside: (_activity, place) => place() };

/** Given before the registration (ui/pointer.mjs imports this file: it cannot be imported back). */
export function areaFirstTools(given) {
  tools = { ...tools, ...given };
}

/** §884: a placement of dnd5e's opened outside a use, the engine's mouse aside (an area placed after a jump, ui/teleport-arrival.mjs). */
export const asidePlacement = (activity, place) => tools.aside(activity, place);

/** The window options of a use, without the dnd5e window (the choice is already made). */
export const noDialog = dialogConfig => ({ ...(dialogConfig ?? {}), configure: false });

/**
 * The dnd5e use window (spell slot level…), without casting: returns the chosen configuration and the level, or
 * null if the window was closed.
 */
export async function configureFirst(activity, usageConfig, dialogConfig) {
  let config = usageConfig;
  if ( (dialogConfig?.configure !== false) && activity._requiresConfigurationDialog?.(usageConfig) && dialogConfig?.applicationClass ) {
    try { config = (await dialogConfig.applicationClass.create(activity, usageConfig, dialogConfig.options ?? {})) ?? usageConfig; }
    catch(err) {
      // Window closed: dnd5e rejects without error (activity-usage-dialog.mjs:556) — nothing is cast. A real error is logged.
      if ( err ) log(`usage dialog of ${activity.item?.name}`, err);
      return null;
    }
  }
  const slot = config.spell?.slot;
  const level = slot ? (activity.actor?.system.spells?.[slot]?.level ?? activity.item.system.level ?? 0) : (activity.item.system.level ?? 0);
  return { config, level };
}

/** Does the content supply this activity's template, to be placed with the mouse (§91: not on its user)? */
const suppliedAtPoint = activity => suppliesTemplate(activity) && !selfAreaOf(activity);

/**
 * Is this use's area placed before the use is paid? True for what dnd5e would place itself after the payment; false for the areas the
 * engine places with no click (§47, §463), for a caller that confirms outright, and once the place is chosen.
 * @param {Activity} activity
 * @param {object} usageConfig
 */
export function areaPlacedFirst(activity, usageConfig) {
  const ours = usageConfig?.[MODULE_ID] ?? {};
  const supplied = suppliedAtPoint(activity);
  const template = (supplied ? withTemplate(activity) : activity)?.target?.template;
  // An item thrown on the ground (§188): its area is placed on use although dnd5e plans none (runtime/items/scatter.mjs).
  const ground = groundPlacedOnUse(activity, usageConfig);
  return placesFirst({
    planned: (usageConfig?.create?.measuredTemplate === true) || ground, supplied,
    declined: !ground && (usageConfig?.create?.measuredTemplate === false),
    shape: !!CONFIG.DND5E?.areaTargetTypes?.[template?.type]?.template,
    placed: !!ours.placed, aimed: !!ours.aimed, confirmed: !!ours.confirmed,
    // What the engine places or replaces itself: on its user (§47), at a teleportation's arrival (§463), a carried light (§254), a rush (§57).
    onSelf: (!supplied && !!selfAreaOf(activity)) || (teleportAreaOf(activity) === "arrival") || !!carriedLightOf(activity?.item)
      || !!lineDashOf(activity),
    canPlace: !!canvas?.ready && !!activity?.actor?.isOwner && game.user.can("REGION_CREATE")
  });
}

/**
 * The activity as the use will scale it (`Activity#use`, « Handle scaling », documents/activity/mixin.mjs): an upcast area takes its
 * size and the region its spell level. On a clone of its own: the clone dnd5e made for this use is left as it is.
 */
async function scaledFor(activity, config) {
  const item = activity.item.clone({}, { keepId: true });
  const own = item.system.activities.get(activity.id);
  if ( typeof own?._prepareUsageScaling !== "function" ) return activity;
  await own._prepareUsageScaling({ ...config }, {}, item);
  return item.system.activities.get(activity.id) ?? activity;
}

/**
 * The level, then the place, then the use.
 * @param {Activity} activity
 * @param {[object, object, object]} usage   Use, dialog and message configurations received by `dnd5e.preUseActivity`.
 * @param {(fn: () => Promise<any>) => Promise<any>} launch  One intention at a time (ui/pointer.mjs, `exclusive`).
 * @returns {Promise<void>}
 */
export function placeThenCast(activity, [usageConfig, dialogConfig, messageConfig], launch) {
  const supplied = suppliedAtPoint(activity);
  const name = activity.item?.name ?? activity.name;
  return holdUsage(activity, (async () => {
    const chosen = await configureFirst(activity, usageConfig, dialogConfig);
    if ( !chosen ) return void endUsage(activity, "cancelled");
    const next = [chosen.config, noDialog(dialogConfig), messageConfig];
    // The « Place Measured Template » box unticked in dnd5e's window: cast with no area, as dnd5e does.
    const ground = groundPlacedOnUse(activity, chosen.config);
    if ( !supplied && !ground && (chosen.config.create?.measuredTemplate !== true) ) return launch(() => castPlaced(activity, next, null));
    const scaled = await scaledFor(activity, chosen.config);
    const placed = await tools.aside(activity, () => placeFirst(supplied ? withTemplate(scaled) : scaled));
    if ( !placed ) {
      log(`${name}: placement given up before the use — nothing used, nothing spent`);
      ui.notifications.info(loc("Visee.Annulee"));
      return void endUsage(activity, "cancelled");
    }
    if ( placed.takenOver ) log(`${name}: placement taken over by a listener — cast with no area of its own`);
    return launch(() => castPlaced(activity, next, placed.takenOver ? null : placed));
  })()).catch(err => log(`${name}: area placed first, use not launched`, err));
}

/**
 * Is the area of this use, placed on its user, shown before the use is paid? `runtime/areas/self-area.mjs` listens to the same hook later
 * than this file: what it will place is read by its own rule.
 */
function areaShownFirst(activity, usageConfig) {
  if ( !game.settings.get(MODULE_ID, SHOWN_SETTING) ) return false;
  const ours = usageConfig?.[MODULE_ID] ?? {};
  return showsFirst({
    setting: true, onSelf: placesOnSelf(activity, usageConfig), elsewhere: !!teleportAreaOf(activity) || !!summonZoneCarrier(activity),
    shown: !!ours.shown, confirmed: !!ours.confirmed,
    canPlace: !!canvas?.ready && !!activity?.actor?.isOwner && game.user.can("REGION_CREATE")
  });
}

/**
 * The area on its user, drawn where it will be until a click (true) or Escape / a right click (false): the core's placement, which the
 * mouse does not move and which creates nothing.
 */
async function lookAt(activity, area) {
  const data = selfAreaRegionData(activity, area.token, area.shape, { stationary: area.stationary });
  let cut = false;
  // The core cuts the drawing by the walls when the mouse moves it (regions.mjs, `#movePlacement`); this one never moves: cut once, here.
  const onMove = ({ document, preview }) => {
    if ( !cut ) {
      cut = true;
      document.updateShapeConstraints();
      preview.renderFlags.set({ refreshShapes: true });
    }
    return false;
  };
  startAimFrames(activity, { dataOf: () => data });
  try {
    return !!(await canvas.regions.placeRegion({ _id: foundry.utils.randomID(), ...data, displayMeasurements: true },
      { create: false, allowRotation: false, onMove }));
  } catch(err) {
    log(`area of ${activity.item?.name ?? activity.name}: not shown, used as without the setting`, err);
    return true;
  } finally { stopAimFrames(); }
}

/** The level, then a look at the area on its user, then the use. Same parameters as `placeThenCast`. */
function showThenCast(activity, [usageConfig, dialogConfig, messageConfig], launch) {
  const name = activity.item?.name ?? activity.name;
  // dnd5e's window does not offer the area's box, which alone would open it (as runtime/areas/self-area.mjs does).
  const asked = { ...usageConfig, create: { ...(usageConfig.create ?? {}), measuredTemplate: false } };
  const options = { ...(dialogConfig?.options ?? {}) };
  options.display = foundry.utils.mergeObject(options.display ?? {}, { create: false }, { inplace: false });
  return holdUsage(activity, (async () => {
    const chosen = await configureFirst(activity, asked, { ...(dialogConfig ?? {}), options });
    if ( !chosen ) return void endUsage(activity, "cancelled");
    const scaled = await scaledFor(activity, chosen.config);
    const area = selfAreaOf(scaled);
    if ( area && !(await tools.aside(activity, () => lookAt(scaled, area), "Zone.Montrer")) ) {
      log(`${name}: area on its user looked at and given up before the use — nothing used, nothing spent`);
      ui.notifications.info(loc("Visee.Annulee"));
      return void endUsage(activity, "cancelled");
    }
    // The area's box goes back as it was asked; whatever else the window chose (a level, a concentration to end) is kept.
    const create = { ...(chosen.config.create ?? {}), measuredTemplate: usageConfig.create?.measuredTemplate };
    return launch(() => castShown(activity, [{ ...chosen.config, create }, dialogConfig, messageConfig]));
  })()).catch(err => log(`${name}: area shown first, use not launched`, err));
}

/** `dnd5e.preUseActivity`: the use is suspended, its place is asked first — or its area shown, when it is on its user. */
function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const first = areaPlacedFirst(activity, usageConfig) ? placeThenCast : (areaShownFirst(activity, usageConfig) ? showThenCast : null);
  if ( !first ) return;
  tools.clear();
  first(activity, [usageConfig, dialogConfig, messageConfig], tools.launch);
  return false;
}

export function registerAreaFirst() {
  game.settings.register(MODULE_ID, SHOWN_SETTING, {
    name: "DND5ECOMBAT.Reglage.selfAreaShown.Nom", hint: "DND5ECOMBAT.Reglage.selfAreaShown.Aide",
    scope: "world", config: true, type: Boolean, default: false
  });
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "area placed first: use not suspended" });
}
