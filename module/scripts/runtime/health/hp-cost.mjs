/**
 * Hit point cost on use (issue #276, core/health/hp-cost.mjs): content `hpCost: { formula, damageType?, irreducible?, activities? }`.
 * The engine rolls the formula on the user, posts the roll for everyone (the dice, their sound, the Dice So Nice wait), then applies
 * the damage to the user — the system's floating number shows it on the token for every client. A replayed area or a repeated save is
 * not a use and costs nothing.
 *
 * When (#532, owner's decision of 2026-12-30: a use given up before it is applied costs nothing; TRN-169…171): a use nothing can take
 * back any more pays as its card is posted. A use that may still be given up — a roll to come, a creature to place, a teleportation to
 * aim — carries `hpCostHeld: true` on its card and pays once applied: its die rolled (whoever rolls it), or its author's client
 * telling so (`hpCostHeld: false`). Given up, its card goes (runtime/engine/cancel.mjs) and nothing was ever taken. Taking first and
 * giving back would have to undo all that damage triggers — a Concentration lost, a fall to 0 Hit Points, other features — and to
 * catch a payment on its way. A card whose cost is due is never erased.
 *
 * The author's client holds and releases, the active GM pays, once per card. Erasing and paying may meet, each on its own client and
 * slowly (a hosted server): both write on the card first — `cancelled` for the one, `hpCostHeld: false` for the other —, then read
 * what the other wrote. The server puts the two writes in one order, the same for everyone: exactly one of them goes on.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { hpCostFor, hpCostDamage, costWaits, costDue } from "../../core/health/hp-cost.mjs";
import { askedAfterPayment, settleFormer, stillOpen } from "../spells/former-concentration.mjs";
import { route } from "../router.mjs";
import { log, loc, sleep, waitForDice } from "../shared.mjs";
import { applyDamageInOrder } from "../../adapter/health/hp-order.mjs";

/** Public hook, on the executor, once the cost is paid: `({ actor, item, activity, total, applied })`. */
export const HP_COST_HOOK = `${MODULE_ID}.hpCost`;

const HELD = "hpCostHeld";
/** The mark of a use being erased (runtime/engine/cancel.mjs). */
const CANCELLED = "cancelled";
/** A use that shows nothing open for two looks in a row is applied (as runtime/spells/former-concentration.mjs). */
const WATCH_MS = 2000;
/** How long the payer leaves the author's client to end the Concentration the use replaces, after a roll. */
const RELEASE_MS = 3000;

/* ----- On the author's client: hold the cost, then release it ----- */

/** `dnd5e.postActivityConsumption`: the card about to be posted says whether its cost waits. */
function onConsumed(activity, usageConfig, messageConfig) {
  const item = activity?.item;
  if ( !item || !messageConfig || !hpCostFor(contentOf(item).entry, activity.id) ) return;
  const waits = costWaits({ type: activity.type, places: (activity.type === "summon") && !!usageConfig?.create?.summons,
    teleports: !!askedAfterPayment(activity, usageConfig).teleports });
  foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.${HELD}`, waits);
}

/** The cards of this client whose use is being erased: nothing makes their cost due meanwhile. */
const givingUp = new Set();
/** The cards of this client whose cost is being made due: the use is applied, although the card does not say so yet. */
const releasing = new Set();
/** The safety nets running on this client: card id → timer. */
const nets = new Map();

function stopNet(id) {
  clearInterval(nets.get(id));
  nets.delete(id);
}

/**
 * The use of this card is about to be erased (runtime/engine/cancel.mjs): its cost must not be taken meanwhile. False when the cost
 * was already due — the use stands, nothing must be given back. Once erased, or if that fails, `erased` closes this.
 * @returns {Promise<boolean>}
 */
export async function giveUpHpCost(message) {
  if ( hpCostPaid(message) ) return false;
  if ( message.getFlag(MODULE_ID, HELD) !== true ) return true;
  givingUp.add(message.id);
  stopNet(message.id);
  await message.setFlag(MODULE_ID, CANCELLED, true);
  if ( message.getFlag(MODULE_ID, HELD) === true ) return true;
  await message.unsetFlag(MODULE_ID, CANCELLED);   // a die rolled elsewhere made it due first
  return false;
}

/** The erasing of this card is over. A card still there (a write that failed) is a use in progress again: its next roll pays. */
export async function erased(message) {
  if ( !givingUp.delete(message.id) ) return;
  if ( game.messages.has(message.id) && message.getFlag(MODULE_ID, CANCELLED) ) await message.unsetFlag(MODULE_ID, CANCELLED);
}

/** The use of this card is applied: the Concentration it replaces ends first, then its cost is due. Nothing when no cost is held. */
export function releaseHpCost(message) {
  if ( (message?.getFlag?.(MODULE_ID, HELD) !== true) || givingUp.has(message.id) || releasing.has(message.id) ) return;
  releasing.add(message.id);
  stopNet(message.id);
  const release = async () => {
    const activity = message.getAssociatedActivity?.();
    if ( activity ) await settleFormer(activity, true);
    if ( game.messages.has(message.id) && (message.getFlag(MODULE_ID, HELD) === true) ) await message.setFlag(MODULE_ID, HELD, false);
  };
  release().catch(err => log(`${message.id}: the cost in Hit Points was not released`, err)).finally(() => releasing.delete(message.id));
}

/** The cost of this card is due or paid: the use stands, whatever window is closed afterwards. */
export function hpCostPaid(message) {
  return (message?.getFlag?.(MODULE_ID, HELD) === false) || releasing.has(message?.id);
}

/** Its user tried to give up a use whose cost is due: nothing is taken back, and why. */
export function tellHpCostPaid(message) {
  const name = (message.getAssociatedItem?.() ?? message.getAssociatedActivity?.()?.item)?.name ?? "";
  log(`${name || message.id}: not given up, its cost in Hit Points is already due`);
  ui.notifications.warn(loc("CoutPV.DejaPaye", { name }));
}

/** The safety net: a use whose exit nobody told (a window closed by the table's delay, an action lost after its card) is applied. */
function watchHeld(activity, _usageConfig, results) {
  const message = results?.message;
  const actor = activity?.actor;
  if ( !actor || (message?.getFlag?.(MODULE_ID, HELD) !== true) ) return;
  let idle = 0;
  if ( givingUp.has(message.id) ) return;
  stopNet(message.id);
  nets.set(message.id, setInterval(() => {
    if ( !game.messages.has(message.id) || (message.getFlag(MODULE_ID, HELD) !== true) ) return stopNet(message.id);
    if ( stillOpen(actor, activity.uuid) ) { idle = 0; return; }
    if ( ++idle >= 2 ) releaseHpCost(message);
  }, WATCH_MS));
}

/* ----- On the active GM: pay, once ----- */

/** The cards whose payment has begun on this client: id → the payment. */
const paying = new Map();

/** Pays the cost of this card, once. */
function pay(message) {
  if ( !paying.has(message.id) ) {
    if ( paying.size >= 200 ) paying.delete(paying.keys().next().value);
    // Skipped because the use was being erased: should that fail, its next roll pays.
    paying.set(message.id, payCost(message).then(begun => { if ( begun === false ) paying.delete(message.id); }));
  }
  return paying.get(message.id);
}

/**
 * The cost of this use is paid, or it has none: what the use does may be applied (dnd5e's `applyDamage` reads the Hit Points, then
 * writes them: two at once on the same creature would lose one). On the active GM, once a die of the use is rolled.
 */
export async function hpCostSettled(message) {
  for ( let waited = 0; (message?.getFlag?.(MODULE_ID, HELD) === true) && (waited < 2 * RELEASE_MS); waited += 50 ) await sleep(50);
  // A payment that fails is told by its own route.
  await paying.get(message?.id)?.then(() => {}, () => {});
}

/** The card is gone or its use is being erased: its cost is not taken. */
const givenUp = message => !game.messages.has(message.id) || !!message.getFlag(MODULE_ID, CANCELLED);

/** Says on the card that its cost is due. False when the use was given up first. */
async function claim(message) {
  try { await message.setFlag(MODULE_ID, HELD, false); }
  catch(err) { if ( game.messages.has(message.id) ) throw err; }   // erased while this was on its way
  return !givenUp(message);
}

/** @returns {Promise<false|void>}  false when nothing was begun: the use was given up. */
async function payCost(message) {
  if ( message.getFlag(MODULE_ID, "areaTick") || message.getFlag(MODULE_ID, "resave") ) return;
  const activity = message.getAssociatedActivity?.();
  const item = activity?.item ?? message.getAssociatedItem?.();
  const actor = message.getAssociatedActor?.() ?? item?.actor ?? null;
  const rule = item ? hpCostFor(contentOf(item).entry, activity?.id) : null;
  if ( !rule || !actor ) return;
  // Told on the card: a second roll of the same use, after a reload of this client or under another GM, pays nothing more.
  if ( givenUp(message) || ((message.getFlag(MODULE_ID, HELD) === true) && !(await claim(message))) ) {
    log(`${item.name}: given up by ${actor.name}, no Hit Point is taken`);
    return false;
  }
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
  // In the creature's turn (§892): a damage reaching the payer at the same instant counts too.
  await applyDamageInOrder(actor, damages, options);
  const after = Number(actor.system?.attributes?.hp?.value ?? 0) + Number(actor.system?.attributes?.hp?.temp ?? 0);
  log(`${item.name}: ${actor.name} pays ${roll.total} hit points (${before} → ${after})`);
  Hooks.callAll(HP_COST_HOOK, { actor, item, activity, total: roll.total, applied: before - after });
}

/** A card is posted: a use that does not wait pays now; a roll settles the use it belongs to, whoever made it. */
async function onMessage(message) {
  if ( message.type === "usage" ) return costDue({ held: message.getFlag(MODULE_ID, HELD) }) ? pay(message) : null;
  // `system.origin`: read in the source, as runtime/engine/cancel.mjs does.
  const usage = message.rolls?.length ? game.messages.get(message._source?.system?.origin ?? "") : null;
  if ( (usage?.type !== "usage") || (usage.getFlag(MODULE_ID, HELD) !== true) ) return;
  // Its author's client says so itself, once the Concentration replaced is ended: one Concentration is tested by the cost, not two.
  const told = usage.author?.active && (message.author === usage.author);
  for ( let waited = 0; told && (waited < RELEASE_MS) && (usage.getFlag(MODULE_ID, HELD) === true); waited += 100 ) await sleep(100);
  if ( game.messages.has(usage.id) && costDue({ held: usage.getFlag(MODULE_ID, HELD), rolled: true }) ) return pay(usage);
}

/** The author's client says the use is applied. */
function onReleased(message, changes) {
  if ( (message.type === "usage") && (foundry.utils.getProperty(changes, `flags.${MODULE_ID}.${HELD}`) === false) ) return pay(message);
}

export function registerHpCost() {
  route("dnd5e.postActivityConsumption", onConsumed, { label: "HP cost: paid before the use is applied" });
  route("dnd5e.postUseActivity", watchHeld, { label: "HP cost: a use whose end nobody tells is not followed" });
  route("createChatMessage", onMessage, { executor: true, label: "HP cost: not paid" });
  route("updateChatMessage", onReleased, { executor: true, label: "HP cost: not paid" });
}
