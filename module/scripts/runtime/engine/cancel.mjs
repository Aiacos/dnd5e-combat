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
}

/** A roll dnd5e attached to this card (`system.origin`, documents/activity/attack.mjs:69, damage.mjs:52): it survives a reload. */
function rolledFrom(message, recent) {
  return recent.some(m => m.rolls?.length && (m._source?.system?.origin === message.id));
}

/** No die yet rolled for this use (attack, damage, save)? */
function noDiceYet(message, recent) {
  return nothingRolledYet({ noted: applied.has(message.id), rollInChat: rolledFrom(message, recent),
    resolution: message.getFlag(MODULE_ID, "resolution") ?? null });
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

/** The cards being erased on this client: a use is given back once (a window that closes, then the right click that closed it). */
const erasing = new Set();

/**
 * Erases a use: resources returned, Concentration removed, card deleted (the GM gives back the budget).
 * #532: the Concentration this use was replacing, kept until it is applied (runtime/spells/former-concentration.mjs), stays.
 */
export async function cancelUsage(message) {
  if ( !message?.id || erasing.has(message.id) || !game.messages.has(message.id) ) return;
  erasing.add(message.id);
  try { await eraseUsage(message); }
  finally { erasing.delete(message.id); }
}

async function eraseUsage(message) {
  const activity = message.getAssociatedActivity?.();
  if ( activity ) await settleFormer(activity, false);
  if ( activity && message.system?.deltas ) await activity.refund(message.system.deltas);
  const effect = concentrationEffectOf(message);
  if ( effect ) await effect.parent?.endConcentration?.(effect);
  // §884: the trace this use left on its user (the Advantage a jump gives) goes with it.
  const traces = Array.from(activity?.actor?.effects ?? []).filter(e => e.getFlag(MODULE_ID, "trace") && (e._source.system?.origin?.message === message.uuid));
  for ( const trace of traces ) await trace.delete();
  await message.setFlag(MODULE_ID, "cancelled", true);
  await message.delete();
  log(`action cancelled before any roll: ${activity?.item?.name ?? message.id}`);
  ui.notifications.info(loc("Annulation.Faite", { name: activity?.item?.name ?? "" }));
}

/**
 * The open roll dialog of an action of this client whose card has no die yet, with this
 * card; null otherwise (a damage dialog after a hit can no longer be canceled: it is the
 * GM's "Cancel"). Synchronous: read on click.
 * @returns {{app: object, message: ChatMessage}|null}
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
    if ( message ) return { app, message };
  }
  return null;
}

/** Closes the roll dialog of an action with no die and erases its use. true if something was canceled. */
export async function cancelPendingRoll() {
  const pending = pendingRoll();
  if ( !pending ) return false;
  await pending.app.close();
  await cancelUsage(pending.message);
  return true;
}
