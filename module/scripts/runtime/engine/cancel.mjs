/**
 * Cancel the current action as long as no die is rolled (SPEC §15.1, "right click cancels"):
 * the use is erased as if it had not taken place. After that, it is the GM's "Undo".
 *
 * On the author's client: the roll dialog still open (attack or damage, nothing rolled)
 * is closed, dnd5e gives back what it had consumed (`Activity#refund` on `system.deltas` of the message,
 * documents/activity/mixin.mjs:385 — the "Refund" button of the card does the same thing,
 * mixin.mjs:1100), the concentration opened by this spell drops, then the card is deleted,
 * marked `cancelled`. The active GM then gives back the budget spending (runtime/turn/turn.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { nothingRolledYet } from "../../core/engine/given-up.mjs";
import { concentrationEffectOf } from "../../adapter/spells/concentration.mjs";
import { settleFormer } from "../spells/former-concentration.mjs";
import { erased, giveUpHpCost, hpCostPaid, releaseHpCost, tellHpCostPaid } from "../health/hp-cost.mjs";
import { refundLegendary } from "../turn/legendary-refund.mjs";
import { log, loc } from "../shared.mjs";

/** Beyond that, a card is no longer "the action in progress". */
const PENDING_MS = 300000;

/**
 * #532: the cards of this client whose use is past « nothing happened yet » — a die rolled here, an area placed. The engine's
 * `resolution` flag says it too, but not at every automation level (Essentials writes none), and later on a player's client.
 */
const applied = new Set();

/** This use is applied: neither the right click nor a roll window that closes erases it any more. */
export function noteApplied(message) {
  if ( !message?.id ) return;
  if ( applied.size >= 200 ) applied.delete(applied.values().next().value);
  applied.add(message.id);
  releaseHpCost(message);   // TRN-169: its cost in Hit Points, held until now, is due
}

/** A roll dnd5e attached to this card (`system.origin`, documents/activity/attack.mjs:69, damage.mjs:52): it survives a reload. */
function rolledFrom(message, recent) {
  return recent.some(m => m.rolls?.length && (m._source?.system?.origin === message.id));
}

/** No die yet rolled for this use (attack, damage, save), and its cost in Hit Points not taken? */
function noDiceYet(message, recent, costPaid=hpCostPaid(message)) {
  return nothingRolledYet({ noted: applied.has(message.id), rollInChat: rolledFrom(message, recent),
    resolution: message.getFlag(MODULE_ID, "resolution") ?? null, costPaid });
}

const recentMessages = () => game.messages.contents.slice(-30).reverse();

/** The latest use card of this activity, from this client, recent. */
export function latestUsageOf(activity, recent=recentMessages()) {
  return recent.find(m => m.isAuthor && (m.type === "usage") && (m.getAssociatedActivity?.()?.uuid === activity?.uuid)
    && ((Date.now() - (m.timestamp ?? 0)) < PENDING_MS)) ?? null;
}

/** The latest use card of this activity, from this client, recent — when it has no die yet. An older one is never « in progress ». */
export function pendingUsageOf(activity) {
  const recent = recentMessages();
  const message = latestUsageOf(activity, recent);
  return (message && noDiceYet(message, recent)) ? message : null;
}

/** The latest use card of this activity that only its cost in Hit Points, already due, keeps from being given up (TRN-171). */
export function paidUsageOf(activity) {
  const recent = recentMessages();
  const message = latestUsageOf(activity, recent);
  return (message && hpCostPaid(message) && noDiceYet(message, recent, false)) ? message : null;
}

/** The cards being erased on this client: a use is given back once (a window that closes, then the right click that closed it). */
const erasing = new Set();

/**
 * Erases a use: resources returned, Concentration removed, card deleted (the GM gives back the budget).
 * #532: the Concentration this use was replacing, kept until it is applied (runtime/spells/former-concentration.mjs), stays; a cost
 * in Hit Points was not taken yet (runtime/health/hp-cost.mjs), there is nothing to give back — and none is taken while the card goes.
 * Due first, by a die rolled elsewhere, the use stands and its user is told.
 */
export async function cancelUsage(message) {
  if ( !message?.id || erasing.has(message.id) || !game.messages.has(message.id) ) return;
  erasing.add(message.id);
  try {
    if ( await giveUpHpCost(message) ) return await eraseUsage(message);
    tellHpCostPaid(message);
    const activity = message.getAssociatedActivity?.();
    if ( activity ) await settleFormer(activity, true);
  }
  finally {
    erasing.delete(message.id);
    await erased(message);
  }
}

async function eraseUsage(message) {
  const activity = message.getAssociatedActivity?.();
  if ( activity ) await settleFormer(activity, false);
  if ( activity && message.system?.deltas ) await activity.refund(message.system.deltas);
  await refundLegendary(message);
  const effect = concentrationEffectOf(message);
  if ( effect ) await effect.parent?.endConcentration?.(effect);
  if ( !message.getFlag(MODULE_ID, "cancelled") ) await message.setFlag(MODULE_ID, "cancelled", true);
  await message.delete();
  log(`action cancelled before any roll: ${activity?.item?.name ?? message.id}`);
  ui.notifications.info(loc("Annulation.Faite", { name: activity?.item?.name ?? "" }));
}

/**
 * The open roll dialog of an action of this client whose card has no die yet, with this
 * card; null otherwise (a damage dialog after a hit can no longer be canceled: it is the
 * GM's "Cancel"). Synchronous: read on click. `paid`: only its cost in Hit Points, already due, keeps it from being cancelled.
 * @returns {{app: object, message: ChatMessage, paid: boolean}|null}
 */
export function pendingRoll() {
  const Dialog = globalThis.dnd5e?.applications?.dice?.RollConfigurationDialog;
  if ( !Dialog ) return null;
  for ( const app of foundry.applications.instances.values() ) {
    if ( !(app instanceof Dialog) || !app.rendered ) continue;
    const activity = app.config?.subject;
    if ( !activity?.uuid || !activity.item ) continue;   // an ability check, not an action
    if ( app.config?.[MODULE_ID]?.dialog ) continue;   // §556: damage the engine rolls after a hit or a save, not cancellable
    const message = pendingUsageOf(activity);
    if ( message ) return { app, message, paid: false };
    const paid = paidUsageOf(activity);
    if ( paid ) return { app, message: paid, paid: true };
  }
  return null;
}

/** Closes the roll dialog of an action with no die and erases its use. true if something was canceled; its cost paid, says why not. */
export async function cancelPendingRoll() {
  const pending = pendingRoll();
  if ( !pending ) return false;
  if ( pending.paid ) { tellHpCostPaid(pending.message); return false; }
  await pending.app.close();
  await cancelUsage(pending.message);
  return true;
}
