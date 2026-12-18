/**
 * What the use behind a resolution cost the budget (Heroes of Faerun F3: « damage dealt as part of the Attack or Magic action »).
 * The usage card is the origin of the attack or damage roll message (§0 of ARCHITECTURE); its cost flag (a reaction strike, a free use)
 * wins over the activity's own activation, and the off-hand attack counts as a Bonus Action (core/turn/usage-cost.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { usageCost } from "../../core/turn/usage-cost.mjs";
import { requestFor } from "./turn.mjs";

/** The cost of the use a resolution came from (`action`, `bonus`, `reaction`, `free`), or null when it cannot be read. */
export function usageCostOfResolution(resolution) {
  const activity = fromUuidSync(resolution?.activity ?? "", { strict: false });
  if ( !activity?.item ) return null;
  const rolled = game.messages.get(resolution.attack?.messageId ?? resolution.damageRoll?.messageId ?? "");
  const card = game.messages.get(rolled?._source?.system?.origin ?? "") ?? rolled;
  const request = requestFor(activity, card?.getFlag(MODULE_ID, "cost") ?? null, { attackMode: card?.getFlag(MODULE_ID, "attackMode") ?? rolled?.system?.mode ?? null });
  return usageCost({ cost: request.cost, offhand: request.offhand, nick: request.nick });
}

/** The mode the attack roll of a resolution was made in (`oneHanded`, `thrown`…), or null: a thrown weapon is not a melee attack. */
export function attackModeOf(resolution) {
  const message = game.messages.get(resolution?.attack?.messageId ?? "");
  return message?.system?.mode ?? message?.rolls?.[0]?.options?.attackMode ?? null;
}
