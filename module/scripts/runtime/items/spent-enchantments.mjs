/**
 * Arcana Unleashed (Prismatic Rune): an enchantment spent by the use of the item it enchants (`enchantmentSpent: true` on the item whose
 * activity places it). The rune's conversion lasts one casting: once the enchanted spell's action is settled — the engine's resolution
 * done (`dnd5e-combat.resolution`), or, with no resolution (nobody in the area), a little after the usage card — the enchantment is removed
 * from the spell. Active GM, as backfire.mjs. The damage is rolled before: the conversion counts for this casting.
 * #532: a use given up spends nothing — its card is gone; while it may still be given up, the enchantment waits.
 */

import { MODULE_ID } from "../../constants.mjs";
import { STEPS } from "../../core/engine/action.mjs";
import { spendStep } from "../../core/items/spent-enchantment.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log } from "../shared.mjs";

/** The usages already settled (one removal per use). */
const settled = new Set();
/** How long a resolution is waited for before settling without it. */
const FALLBACK_MS = 15000;

/** The enchantments on `item` whose source item declares `enchantmentSpent`. */
export function spentEnchantmentsOn(item) {
  return (item?.effects ?? []).filter(e => e.isAppliedEnchantment && (contentOf(originItemOf(e)).entry?.enchantmentSpent === true));
}

async function settle(key, item) {
  if ( !key || settled.has(key) ) return;
  settled.add(key);
  const actor = item?.actor;
  if ( !actor || !actor.items.has(item.id) ) return;
  const spent = spentEnchantmentsOn(item).filter(e => item.effects.has(e.id));
  if ( !spent.length ) return;
  await item.deleteEmbeddedDocuments("ActiveEffect", spent.map(e => e.id)).catch(err => {
    if ( !/does not exist/i.test(err?.message ?? "") ) throw err;
  });
  log(`${item.name}: ${spent.map(e => e.name).join(", ")} spent by the use, removed`);
}

function onResolution(resolution) {
  if ( resolution?.step !== STEPS.DONE ) return;
  const activity = fromUuidSync(resolution.activity ?? "", { strict: false });
  const item = activity?.item;
  if ( !spentEnchantmentsOn(item).length ) return;
  enqueue(`spent-enchantment:${item.uuid}`, () => settle(resolution.origin ?? resolution.carrier ?? resolution.id, item));
}

/** Is a die of the use of this card in the chat (`system.origin`, documents/activity/attack.mjs:69, damage.mjs:52)? */
const rolledFrom = id => game.messages.some(m => m.rolls?.length && (m._source?.system?.origin === id));

function onUsage(message) {
  if ( (message.type !== "usage") || message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
  const item = message.getAssociatedActivity?.()?.item;
  if ( !spentEnchantmentsOn(item).length ) return;
  const { type } = message.getAssociatedActivity();
  const posted = Date.now();
  const look = () => {
    const card = game.messages.get(message.id);
    const step = spendStep({ card: !!card, resolution: !!card?.getFlag(MODULE_ID, "resolution"), type, rolled: rolledFrom(message.id), age: Date.now() - posted });
    if ( step === "wait" ) return void setTimeout(look, FALLBACK_MS);
    if ( step === "spend" ) enqueue(`spent-enchantment:${item.uuid}`, () => settle(message.id, item));
  };
  setTimeout(look, FALLBACK_MS);
}

export function registerSpentEnchantments() {
  route(`${MODULE_ID}.resolution`, onResolution, { executor: true, label: "spent enchantment not removed" });
  route("createChatMessage", onUsage, { executor: true, label: "spent enchantment not removed" });
}
