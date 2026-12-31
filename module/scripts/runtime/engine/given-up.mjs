/**
 * #532 (owner's decision of 2026-12-30): a use given up before it is applied costs nothing — also where dnd5e only asks after the
 * payment, so that nothing could be asked first:
 *
 *  - the place of a summoned creature (`SummonActivity#_finalizeUsage` → `placeSummons`, documents/activity/summon.mjs): placed
 *    nowhere (Escape, right click), or no creature chosen in dnd5e's browser (a summon by challenge rating), the use is erased;
 *  - the arrival of a teleportation of the caster (runtime/movement/teleport.mjs, after the card): aiming given up, the use is erased;
 *  - the roll window of the use itself (`_triggerSubsequentActions`: attack, damage): closed without rolling — Escape, its cross,
 *    or the engine's right click (§15.1) —, the use is erased.
 *
 * « Erased » is runtime/engine/cancel.mjs: dnd5e gives back what it consumed, the Concentration this use opened drops, the card goes
 * and the active GM gives the action back. The Concentration the use was replacing was kept meanwhile
 * (runtime/spells/former-concentration.mjs) and simply stays. On the client that uses the activity.
 */

import { MODULE_ID } from "../../constants.mjs";
import { summonOutcome, teleportOutcome, closedRollWindow, appliedOnceUsed } from "../../core/engine/given-up.mjs";
import { closedByTheDelay } from "../../adapter/table/dialogs.mjs";
import { isVanilla } from "../../adapter/table/vanilla-state.mjs";
import { cancelUsage, paidUsageOf, pendingUsageOf, latestUsageOf, noteApplied } from "./cancel.mjs";
import { tellHpCostPaid } from "../health/hp-cost.mjs";
import { settleFormer } from "../spells/former-concentration.mjs";
import { teleportSelf, selfTeleportOf } from "../movement/teleport.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const failed = what => err => log(`${what}: the use given up was not erased`, err);

/**
 * The summons by challenge rating whose placement began on this client (activity uuid → was dnd5e's compendium browser shown?):
 * `placeSummons` returns nothing both when a listener refuses `dnd5e.preSummon` to place by itself, and when the browser
 * (`queryActor`, documents/activity/summon.mjs:241) is closed with no creature chosen. Only the second is given up.
 */
const choosing = new Map();

/** `dnd5e.preSummon`, after every listener of the engine: none took the placement over. */
function onPreSummon(activity) {
  if ( activity?.uuid && (activity.summon?.mode === "cr") ) choosing.set(activity.uuid, false);
}

function onBrowserShown() {
  for ( const uuid of choosing.keys() ) choosing.set(uuid, true);
}

/** `dnd5e.postUseActivity`: a summon whose creature was placed nowhere is given up; placed, it is applied. */
function onPostUse(activity, usageConfig, results) {
  // An area on the scene: the use is applied, whatever roll window the card opens later.
  const ours = usageConfig?.[MODULE_ID] ?? {};
  if ( results && appliedOnceUsed({ placed: ours.placed?.regions?.length ?? 0, templates: results.templates?.length ?? 0,
    aimed: !!ours.aimed, onSelf: !!ours.selfArea }) ) noteApplied(results.message);
  // `summoned` undefined: the placement was handed over (`dnd5e.preSummon` refused by a listener that places itself) — not given
  // up; or dnd5e's browser was closed with no creature chosen — given up.
  const notChosen = choosing.get(activity?.uuid) === true;
  choosing.delete(activity?.uuid);
  const outcome = summonOutcome({ summons: !!results && (activity?.type === "summon") && !!usageConfig?.create?.summons,
    placed: Array.isArray(results?.summoned) ? results.summoned.length : null, notChosen, card: !!results?.message });
  if ( outcome === "ignore" ) return;
  if ( outcome === "applied" ) {
    noteApplied(results.message);   // the creature is on the scene: nothing takes this use back any more
    return void settleFormer(activity, true).catch(failed(activity.item?.name));
  }
  log(`${activity.item?.name}: no creature ${notChosen ? "chosen" : "placed"}, the use is given up`);
  cancelUsage(results.message).catch(failed(activity.item?.name));
}

/**
 * The teleportation of the caster that follows the use (§16.10): aimed now; given up (Escape), the use is erased when the
 * teleportation was all it did.
 * @param {Activity} activity
 * @param {ChatMessage|null} message   The card of the use.
 * @returns {Promise<boolean>}  true if the creature teleported.
 */
export async function teleportOrGiveUp(activity, message) {
  const token = activity?.getUsageToken?.() ?? activity?.actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  const done = await teleportSelf(activity);
  // The creature has moved: a use that also rolls (a save at the arrival) is past « before any roll », whatever its card shows.
  if ( done ) noteApplied(message);
  if ( teleportOutcome({ done, onScene: !!token?.object, card: !!message && game.messages.has(message.id), type: activity.type,
    first: !!selfTeleportOf(activity)?.targets }) === "applied" ) {
    await settleFormer(activity, true);
    return done;
  }
  log(`${activity.item?.name}: teleportation given up, the use is given up`);
  await cancelUsage(message);
  return false;
}

/** A roll window of dnd5e closes: rolled, the use is applied; closed without rolling while its card has no die yet, it is erased. */
function onRollWindowClosed(app) {
  const activity = app?.config?.subject;
  const action = !!activity?.uuid && !!activity.item;   // else an ability check, not an action
  const pending = action ? pendingUsageOf(activity) : null;
  const message = pending ?? (action ? paidUsageOf(activity) : null);
  // Rolled: `dnd5e.rollAttack` / `rollDamage` settle it. Closed by the table's delay: the card keeps its roll button, the use stands.
  const outcome = closedRollWindow({ action, engine: !!app?.config?.[MODULE_ID]?.dialog, rolled: !!app?.rolls?.length,
    byDelay: closedByTheDelay(app), pending: !!pending, paid: !!message && !pending, chained: !!message?.getFlag(MODULE_ID, "projectileOf"),
    vanilla: action && (isVanilla(app.config) || isVanilla(message)) });
  if ( outcome === "ignore" ) return;
  if ( outcome === "paid" ) tellHpCostPaid(message);
  if ( outcome !== "erase" ) return void settleFormer(activity, true).catch(failed(activity.item.name));
  cancelUsage(message).catch(failed(activity.item.name));
}

export function registerGivenUp() {
  route("dnd5e.preSummon", onPreSummon, { label: "summon by challenge rating: its choice not followed" });
  route("renderCompendiumBrowser", onBrowserShown, { label: "summon by challenge rating: its browser not seen" });
  route("dnd5e.postUseActivity", onPostUse, { label: "summon given up: use not erased" });
  route("closeRollConfigurationDialog", onRollWindowClosed, { label: "roll window closed: use not erased" });
  // A die is rolled on this client: the use it belongs to is applied (the engine's own record comes later, and not at every level).
  const rolled = (_rolls, { subject }={}) => { if ( subject?.uuid ) noteApplied(latestUsageOf(subject)); };
  route("dnd5e.rollAttack", rolled, { label: "attack rolled: use not noted as applied" });
  route("dnd5e.rollDamage", rolled, { label: "damage rolled: use not noted as applied" });
}
