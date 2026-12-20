/**
 * Heroes of Faerun F8 C, Boon of Bountiful Health seen from Foundry: what the actor's items declare (`tempHpBonus`, `hitDiceMaximum`).
 */

import { contentOf } from "../content/content.mjs";
import { boostedTempHp } from "../../core/health/bountiful-health.mjs";

/** The bonus every Temporary Hit Points gain of this actor receives (the sum over its items), 0 without the boon. */
export function tempHpBonusOf(actor) {
  return (actor?.items ?? []).reduce((sum, i) => sum + (Number(contentOf(i).entry?.tempHpBonus) || 0), 0);
}

/** The Temporary Hit Points this actor gains from `amount` (an engine write, or a `temphp` application). */
export const tempHpGain = (actor, amount) => boostedTempHp(amount, tempHpBonusOf(actor));

/** Does the actor roll the Hit Dice it spends at their maximum? */
export function hitDiceAtMaximum(actor) {
  return (actor?.items ?? []).some(i => contentOf(i).entry?.hitDiceMaximum === true);
}
