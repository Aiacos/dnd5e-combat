/**
 * #532 (owner's decision of 2026-12-30): a use given up before it is applied costs nothing — also where dnd5e only asks after the
 * payment, so that nothing could be asked first:
 *
 *  - the place of a summoned creature (`SummonActivity#_finalizeUsage` → `placeSummons`, documents/activity/summon.mjs): placed
 *    nowhere (Escape, right click), the use is erased;
 *  - the arrival of a teleportation of the caster (runtime/movement/teleport.mjs, after the card): aiming given up, the use is erased;
 *  - the roll window of the use itself (`_triggerSubsequentActions`: attack, damage): closed without rolling — Escape, its cross,
 *    or the engine's right click (§15.1) —, the use is erased.
 *
 * « Erased » is runtime/engine/cancel.mjs: dnd5e gives back what it consumed, the Concentration this use opened drops, the card goes
 * and the active GM gives the action back. The Concentration the use was replacing was kept meanwhile
 * (runtime/spells/former-concentration.mjs) and simply stays. On the client that uses the activity.
 */

import { MODULE_ID } from "../../constants.mjs";
import { summonOutcome, teleportOutcome, closedRollWindow } from "../../core/engine/given-up.mjs";
import { closedByTheDelay } from "../../adapter/table/dialogs.mjs";
import { cancelUsage, pendingUsageOf } from "./cancel.mjs";
import { settleFormer } from "../spells/former-concentration.mjs";
import { teleportSelf } from "../movement/teleport.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const failed = what => err => log(`${what}: the use given up was not erased`, err);

/** `dnd5e.postUseActivity`: a summon whose creature was placed nowhere is given up; placed, it is applied. */
function onPostUse(activity, usageConfig, results) {
  // `summoned` undefined: the placement was handed over (`dnd5e.preSummon` refused by a listener that places itself) — not given up.
  const outcome = summonOutcome({ summons: !!results && (activity?.type === "summon") && !!usageConfig?.create?.summons,
    placed: Array.isArray(results?.summoned) ? results.summoned.length : null, card: !!results?.message });
  if ( outcome === "ignore" ) return;
  if ( outcome === "applied" ) return void settleFormer(activity, true).catch(failed(activity.item?.name));
  log(`${activity.item?.name}: no creature placed, the use is given up`);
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
  if ( teleportOutcome({ done, onScene: !!token?.object, card: !!message && game.messages.has(message.id), type: activity.type }) === "applied" ) {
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
  const message = action ? pendingUsageOf(activity) : null;
  // Rolled: `dnd5e.rollAttack` / `rollDamage` settle it. Closed by the table's delay: the card keeps its roll button, the use stands.
  const outcome = closedRollWindow({ action, engine: !!app?.config?.[MODULE_ID]?.dialog, rolled: !!app?.rolls?.length,
    byDelay: closedByTheDelay(app), pending: !!message });
  if ( outcome === "ignore" ) return;
  if ( outcome === "applied" ) return void settleFormer(activity, true).catch(failed(activity.item.name));
  cancelUsage(message).catch(failed(activity.item.name));
}

export function registerGivenUp() {
  route("dnd5e.postUseActivity", onPostUse, { label: "summon given up: use not erased" });
  route("closeRollConfigurationDialog", onRollWindowClosed, { label: "roll window closed: use not erased" });
}
