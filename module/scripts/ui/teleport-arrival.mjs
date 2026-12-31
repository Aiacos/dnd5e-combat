/**
 * §884: what a teleportation leaves to its user once arrived, on their client.
 *  - `teleport.targets`: the activity affects creatures chosen near the new space (Fey Step, Mirthful) — the list opens after the jump,
 *    the creatures picked are written on the card already paid, and its resolution starts on them (`runtime/engine/late-targets.mjs`).
 *    So no aim before the use: a target already designated is let go. The list closed: the jump stands, nobody is affected.
 *  - `teleport.area.near`: the area is placed with the mouse near the new space (Fey Step, Tricksy), dnd5e's own placement. Too far, the
 *    reason and « do it anyway »; Escape: the jump stands, there is no area.
 * Both only when the engine opens the aim of the jump itself (`teleportPlanning`): otherwise dnd5e's own order.
 */

import { MODULE_ID } from "../constants.mjs";
import { teleportAreaOf } from "../adapter/areas/self-area.mjs";
import { tokenBox } from "../adapter/movement/teleport-with.mjs";
import { lengthIn } from "../adapter/movement/units.mjs";
import { areaWithin } from "../core/movement/teleport-with.mjs";
import { targetDescriptorsOf } from "../adapter/areas/pick-targets.mjs";
import { selfTeleportOf } from "../runtime/engine/actions.mjs";
import { placeFirst, placedRegions } from "../runtime/areas/placed-first.mjs";
import { LATE_TARGETS } from "../runtime/engine/late-targets.mjs";
import { askAnyway } from "../runtime/turn/turn.mjs";
import { route } from "../runtime/router.mjs";
import { loc, log } from "../runtime/shared.mjs";
import { askPickTargets } from "./pick-targets.mjs";
import { asidePlacement } from "./area-first.mjs";

const planning = () => game.settings.get(MODULE_ID, "teleportPlanning") !== false;

/** Are this activity's targets chosen after its jump? */
export function targetsAfterJump(activity) {
  return planning() && !!selfTeleportOf(activity)?.targets;
}

/** Is nobody aimed at before the jump: its targets come after it, or the question « who teleports » chooses the creature (Balor)? */
export function noAimBeforeJump(activity) {
  return targetsAfterJump(activity) || (planning() && !!selfTeleportOf(activity)?.mover);
}

/** Is this activity's area placed with the mouse after its jump? */
export function areaAfterJump(activity) {
  return planning() && !!teleportAreaOf(activity)?.near;
}

const usageToken = activity => activity.getUsageToken?.() ?? activity.actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/** `dnd5e.preUseActivity`: nobody is aimed at, nothing is placed before the jump. */
function onPreUse(activity, usageConfig) {
  if ( usageConfig?.subsequentActions === false ) return;
  if ( noAimBeforeJump(activity) && game.user.targets.size ) canvas.tokens?.setTargets([]);
  if ( areaAfterJump(activity) ) (usageConfig.create ??= {}).measuredTemplate = false;
}

async function pickAfterJump(activity, token, { count, within, units }, message) {
  if ( !message || !game.messages.has(message.id) ) return;
  const choice = await askPickTargets(activity, { centers: [token], rule: { radius: within, units, max: count, sees: true } });
  if ( !choice || !game.messages.has(message.id) ) return void log(`${activity.item.name}: nobody chosen near the arrival`);
  await message.update({ "system.targets": targetDescriptorsOf(choice.tokens), [`flags.${MODULE_ID}.${LATE_TARGETS}`]: true });
}

async function placeAfterJump(activity, token, { near, units }) {
  const grid = token.parent.grid;
  const reach = lengthIn(near, units, grid.units);
  const limits = { reach, cell: grid.distance, perUnit: grid.size / grid.distance };
  ui.notifications.info(loc("Teleport.PlacerZone", { item: activity.item.name, distance: Math.round(reach * 10) / 10, units: grid.units }));
  for (;;) {
    const placed = await asidePlacement(activity, () => placeFirst(activity));
    if ( !placed?.regions ) return void log(`${activity.item.name}: area not placed after the jump`);
    const body = tokenBox(token);
    const far = placed.regions.some(region => (region.shapes ?? []).some(shape => !areaWithin(shape, body, limits)));
    if ( far && !(await askAnyway(`${activity.item.name} — ${token.name}`,
      [loc("Teleport.ZoneLoin", { distance: Math.round(reach * 10) / 10, units: grid.units, name: token.name })],
      { actor: token.actor, item: activity.item, token })) ) continue;
    return placedRegions(activity, { [MODULE_ID]: { placed } });
  }
}

/** The creature has arrived: the rest of its feature. */
export async function afterJump(activity, message) {
  const token = usageToken(activity);
  const rule = selfTeleportOf(activity);
  if ( !token || !rule ) return;
  if ( rule.targets ) await pickAfterJump(activity, token, rule.targets, message);
  if ( rule.area?.near ) await placeAfterJump(activity, token, rule.area);
}

/** Before every aim of the engine (dnd5e-combat.mjs, order of the `register…()`). */
export function registerTeleportArrival() {
  route("dnd5e.preUseActivity", onPreUse, { label: "teleportation: aim before the jump not set aside" });
}
