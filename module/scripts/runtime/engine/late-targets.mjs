/**
 * §884: a use whose targets are chosen after it was paid (« teleports, then one creature within 10 feet of itself », ui/teleport-arrival.mjs).
 * Its card opened no resolution (no target); its author writes the creatures picked on it with this mark, and the active GM opens the
 * resolution then, on the same card: one use, one payment.
 */

import { MODULE_ID } from "../../constants.mjs";
import { route } from "../router.mjs";
import { onUsageMessage } from "./engine-messages.mjs";

/** The flag of the usage message, `true` once its targets are written. */
export const LATE_TARGETS = "lateTargets";

function onUpdate(message, change) {
  if ( (message.type !== "usage") || (foundry.utils.getProperty(change, `flags.${MODULE_ID}.${LATE_TARGETS}`) !== true) ) return;
  return onUsageMessage(message);
}

export function registerLateTargets() {
  route("updateChatMessage", onUpdate, { executor: true, notify: "DND5ECOMBAT.ResolutionInterrompue", label: "targets chosen after the jump: not resolved" });
}
