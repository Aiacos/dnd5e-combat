/**
 * Spell defenses at work (SPEC §16.46). Resistance: in the application of damage by the engine (adapter/engine/messages.mjs,
 * runtime/engine/engine.mjs). Arcane Vigor: the intent "spend these Hit Dice" (window of ui/vigor.mjs).
 */

import { spendHitDiceToHeal } from "../../adapter/damage/defenses.mjs";
import { log } from "../shared.mjs";

/** §16.46: "spend `count` Hit Dice `die` to heal" intent. */
export async function healWithHitDice(activity, die, count) {
  const roll = await spendHitDiceToHeal(activity, die, count);
  if ( roll ) log(`${activity.actor.name}: ${activity.item.name}, ${count}${die} → ${roll.total} HP`);
  return roll;
}

export function registerDefenses() {
  // Nothing to hook up: the reduction goes through the engine's damage application (§16.46).
}
