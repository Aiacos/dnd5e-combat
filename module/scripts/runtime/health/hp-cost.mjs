/**
 * Hit point cost on use (issue #276, core/health/hp-cost.mjs): content `hpCost: { formula, damageType?, irreducible?, activities? }`.
 * When the usage card of the item (or of one of these activities) is posted, the engine rolls the formula on the user, posts the
 * roll for everyone (the dice, their sound, the Dice So Nice wait), then applies the damage to the user — the system's floating
 * number shows it on the token for every client. A replayed area or a repeated save is not a use and costs nothing.
 * Executor client only.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { hpCostFor, hpCostDamage } from "../../core/health/hp-cost.mjs";
import { route } from "../router.mjs";
import { log, loc, waitForDice } from "../shared.mjs";

/** Public hook, on the executor, once the cost is paid: `({ actor, item, activity, total, applied })`. */
export const HP_COST_HOOK = `${MODULE_ID}.hpCost`;

async function onUsage(message) {
  if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
  const activity = message.getAssociatedActivity?.();
  const item = activity?.item ?? message.getAssociatedItem?.();
  const actor = message.getAssociatedActor?.() ?? item?.actor ?? null;
  const rule = item ? hpCostFor(contentOf(item).entry, activity?.id) : null;
  if ( !rule || !actor ) return;
  const data = activity?.getRollData?.() ?? item.getRollData?.() ?? actor.getRollData?.() ?? {};
  const roll = await new Roll(rule.formula, data).evaluate();
  const speaker = message.speaker ?? ChatMessage.implementation.getSpeaker({ actor });
  const card = await roll.toMessage({ speaker,
    flavor: loc("CoutPV.Carte", { item: item.name, name: actor.name }),
    flags: { [MODULE_ID]: { hpCost: { item: item.uuid, activity: activity?.id ?? null } } } });
  if ( card ) await waitForDice(card);
  const cost = hpCostDamage(rule, roll.total);
  if ( !cost ) return;
  const before = Number(actor.system?.attributes?.hp?.value ?? 0) + Number(actor.system?.attributes?.hp?.temp ?? 0);
  const { damages, options } = cost;
  await actor.applyDamage(damages, options);
  const after = Number(actor.system?.attributes?.hp?.value ?? 0) + Number(actor.system?.attributes?.hp?.temp ?? 0);
  log(`${item.name}: ${actor.name} pays ${roll.total} hit points (${before} → ${after})`);
  Hooks.callAll(HP_COST_HOOK, { actor, item, activity, total: roll.total, applied: before - after });
}

export function registerHpCost() {
  route("createChatMessage", onUsage, { executor: true, label: "HP cost: not paid" });
}
