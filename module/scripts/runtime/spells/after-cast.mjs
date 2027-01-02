/**
 * After casting one's own spell (content key `afterCast`, core/spells/after-cast.mjs; Arcana Unleashed lot 3, family F1). On the active
 * GM, at the usage message of a spell: each item of the caster that carries a matching rule either regains one expended use, or
 * offers its activity to the caster's owner ("No" first) — or plays it without asking (`ask: false`) — on the caster, on one of
 * the spell's targets, or on a creature the caster sees within the activity's range. `scaling: "slot"` uses it at the slot's level,
 * `healBonus: "slot"` adds that level to its healing.
 * `restore`: when the feature has no use left, the same question says so and names the price that gives it back; paid only on a yes.
 * `slot: "spent"`: the rule also answers the slots the Core spends itself, with no usage card (a smite, a spell readied).
 * The activity's use is dnd5e's: its consumption (uses, Channel Divinity, Hit Dice) is paid there, its card and animation shown to
 * everyone.
 * `strike: "bonus"` (Song of Victory) offers nothing: it leaves a mark in the caster's turn budget that lets the next weapon attack of
 * the turn be paid by the Bonus Action (core/turn/granted-strike.mjs, read by runtime/turn/strike-cost.mjs).
 */

import { MODULE_ID } from "../../constants.mjs";
import { afterCastRules, afterCastAction, startsCast, afterCastActivities, scalingFor, healBonusFor, healBonusRoll, rolledActivity } from "../../core/spells/after-cast.mjs";
import { grantedStrikeMark } from "../../core/turn/granted-strike.mjs";
import { combatantFor, currentTurnKey } from "../../adapter/turn/turn.mjs";
import { castOf, castWithoutCard, restorePrice, afterCastCandidates } from "../../adapter/spells/after-cast.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { maximizeDialogConfig } from "../../adapter/damage/maximize.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { usageLimitProblems } from "../../adapter/turn/limits.mjs";
import { offerEffectHitDice, registerEffectHitDice } from "./effect-hit-dice.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc, notice, sleep, logQuiet } from "../shared.mjs";

const CARD_WAIT_MS = 3000;

/** One expended use of the item back (Instinctive Charm, Divination Adept: "you regain your expended use of it"). */
async function regainUse(item, cast) {
  const spent = Number(item.system.uses?.spent) || 0;
  if ( !(Number(item.system.uses?.max) > 0) || !(spent > 0) ) return false;
  await item.update({ "system.uses.spent": spent - 1 });
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: cast.actor }),
    content: `<p>${game.i18n.format("DND5ECOMBAT.Recharge", { item: item.name, n: 1, spell: cast.spell.name })}</p>`,
    flags: { [MODULE_ID]: { recharged: { item: item.system.identifier, actor: cast.actor.uuid, amount: 1 } } }
  });
  return true;
}

/** The activity used on `token`, without dnd5e's window; a healing is rolled here (as runtime/characters/felled.mjs). Also runtime/summons/on-summon.mjs. */
export async function useOn(activity, token, rule, cast) {
  if ( token?.object && canvas?.ready ) canvas.tokens.setTargets([token.id]);
  const scaling = scalingFor(rule, cast);
  const used = await activity.use({ subsequentActions: false, [MODULE_ID]: { confirmed: true }, ...(scaling !== undefined ? { scaling } : {}) },
    { configure: false },
    { data: { speaker: ChatMessage.implementation.getSpeaker({ actor: cast.actor, token: cast.token ?? undefined }) } });
  if ( used?.message && (activity.type === "heal") ) {
    // `healBonus: "slot"`: the slot's level, a flat part of the same healing (Necromancy Adept).
    // Rolled on the use's scaled copy: `@scaling` is the slot's level there (`scaling: "slot"`).
    const rolled = rolledActivity(used, activity);
    const roll = healBonusRoll(healBonusFor(rule, cast), Array.from(rolled.healing?.types ?? []), rolled.getRollData?.() ?? {});
    const extra = roll ? { rolls: [roll] } : {};
    await rolled.rollDamage(extra, maximizeDialogConfig(null, rolled.actor) ?? { configure: false }, { data: { system: { origin: used.message.id } } });
  }
  return !!used;
}

/** What gives the feature's use back (`restore`), when it can be paid: the activity, the name of what is spent, how many are left. */
function restoreOf(item, rule) {
  const activity = rule.restore ? item.system.activities?.get(rule.restore) : null;
  if ( !activity ) return null;
  const { payment, name } = restorePrice(activity);
  const left = usesLeftFor(payment);
  return (left > 0) ? { activity, name, left } : null;
}

/** The use paid back, once the player has said yes; false when it can no longer be. What is left is read again: time went by in the window. */
async function payRestore(item, rule, activityId, cast) {
  const left = () => usesLeftFor(item.system.activities.get(activityId));
  if ( left() > 0 ) return true;
  const restore = restoreOf(item, rule);
  if ( restore ) await useOn(restore.activity, cast.token, {}, cast);
  if ( left() > 0 ) return true;
  log(`${item.name}: its use could not be restored`);
  return false;
}

async function offer(item, rule, cast, message, action) {
  // The activity's own rule (`whileEffect`) holds here too: the use offered is confirmed beforehand, nothing refuses it later.
  const known = afterCastActivities(rule).map(id => item.system.activities?.get(id))
    .filter(a => a && !usageLimitProblems(a, { inCombat: false, ownTurn: true }).issues.includes("needsEffect"));
  const payable = known.filter(a => usesLeftFor(a) > 0);
  const restore = payable.length ? null : restoreOf(item, rule);
  const activities = restore ? known : payable;
  if ( !activities.length ) return;
  const candidates = afterCastCandidates(rule, cast, activities[0], message);
  if ( !candidates.length ) return;
  let activity = activities[0];
  let chosen = candidates[0];
  if ( (action === "offer") || (candidates.length > 1) || (activities.length > 1) ) {
    const self = (rule.target ?? "self") === "self";
    // On the caster: one button per activity ("Yes" when there is one); on another creature: one button per creature.
    const options = self
      ? activities.map(a => ({ id: a.id, label: (activities.length > 1) ? (a.name || item.name) : loc("AfterCast.Yes") }))
      : candidates.map(t => ({ id: t.uuid, label: t.name }));
    const words = { item: item.name, activity: (activities.length > 1) ? item.name : (activity.name || item.name), spell: cast.spell.name };
    const answer = await askChoice(cast.actor, {
      actor: cast.actor.uuid, item: item.name,
      prompt: restore ? loc("AfterCast.QuestionRestore", { ...words, cost: restore.name, left: restore.left }) : loc("AfterCast.Question", words),
      // "No" on a question about the caster itself, "Nobody" when creatures are offered; chosen beforehand in the dropdown a long list becomes,
      // which sorts its names: confirming without choosing spends nothing.
      options: [{ id: "no", label: loc(self ? "AfterCast.No" : "Balayage.Non"), preselect: true }, ...options]
    });
    if ( self ) {
      activity = activities.find(a => a.id === answer?.id) ?? null;
      chosen = activity ? candidates[0] : null;
    } else chosen = candidates.find(t => t.uuid === answer?.id) ?? null;
  }
  if ( !chosen || !activity ) return;
  if ( restore ) {
    if ( !(await payRestore(item, rule, activity.id, cast)) ) return;
    activity = item.system.activities.get(activity.id);   // read again: its item has just been updated
  }
  log(`${item.name}: ${activity.name || activity.id} after ${cast.spell.name}, on ${chosen.name}`);
  await useOn(activity, chosen, rule, cast).catch(err => console.error(`${MODULE_ID} | ${item.name}`, err));
}

/**
 * `strike`: the weapon attack the cast allows for the Bonus Action. The mark is written alone (its own key of the turn budget): the
 * spending of the cast itself is written at the same time and carries the rest of the budget.
 */
async function allowStrike(item, cast, message) {
  const combatant = combatantFor(cast.actor);
  if ( !combatant ) { log(`${item.name}: no strike allowed after ${cast.spell.name} (not in a combat)`); return; }
  // Hook-order dependence: the cast's own spending (runtime/turn/turn.mjs, `onUsageMessage`) sends its budget write synchronously on the same
  // `createChatMessage`, before this queued handler runs; this single-key update therefore lands after it and is not overwritten by it.
  const mark = grantedStrikeMark(currentTurnKey(), item.system.identifier);
  await combatant.update({ [`flags.${MODULE_ID}.turn.grantedStrike`]: mark });
  if ( message ) await recordOnCard(message, mark);
  log(`${item.name}: a weapon attack allowed for the Bonus Action after ${cast.spell.name}`);
  const token = cast.token ?? combatant.token;
  if ( token ) notice(token, { key: "AfterCast.StrikeAllowed", data: { item: item.name } }, "gain", { all: true, action: "stage", outcome: "success" });
}

/**
 * The mark joins the "spent" record of the cast's card (its budget before and after), so a cast cancelled before any roll takes the mark back
 * with the Action it gives back (core/turn/turn.mjs, `refundUse`). The record is written by the turn code on the same message: waited for.
 */
async function recordOnCard(message, mark) {
  let spent = message.getFlag(MODULE_ID, "spent");
  for ( let waited = 0; !spent && (waited < CARD_WAIT_MS); waited += 100 ) { await sleep(100); spent = message.getFlag(MODULE_ID, "spent"); }
  if ( !spent ) return log(`${message.id}: the cast has no spending record: its strike mark is not taken back if it is cancelled`);
  await message.setFlag(MODULE_ID, "spent", { ...spent, after: { ...spent.after, grantedStrike: mark } });
}

/** A use that is not a spell cast: nothing is allowed; said once for each feature of the user that carries a `strike` rule. */
function noStrikeFor(message) {
  const actor = message.getAssociatedActor?.();
  for ( const item of Array.from(actor?.items ?? []) ) {
    if ( afterCastRules(contentOf(item).entry?.afterCast).some(rule => rule.strike) ) log(`${item.name}: no strike allowed (the use is not a spell cast)`);
  }
}

/** One feature's rule, for the cast. */
async function onRule(item, rule, cast, message) {
  const action = afterCastAction(rule, cast);
  if ( !action ) {
    if ( rule.strike ) log(`${item.name}: no strike allowed after ${cast.spell.name} (casting time ${cast.castTime}, ${cast.ownTurn ? "own turn" : "not its turn"})`);
    return;
  }
  if ( action === "strike" ) return allowStrike(item, cast, message);
  if ( action === "regain" ) {
    if ( await regainUse(item, cast) ) log(`${item.name}: a use regained (${cast.spell.name})`);
    return;
  }
  return offer(item, rule, cast, message, action);
}

/** The caster's features that answer the cast, one after the other. One that fails does not take the others, or the Hit Dice offer, with it. */
async function answerCast(cast, message, keep) {
  for ( const item of Array.from(cast.actor.items) ) {
    for ( const rule of afterCastRules(contentOf(item).entry?.afterCast).filter(keep) ) {
      await onRule(item, rule, cast, message).catch(err => { logQuiet(err); log(`${item.name}: after ${cast.spell.name}: ${err.message}`); });
    }
  }
}

/** A slot the Core spent itself, with no usage card: only the rules that ask for a slot really spent. */
function onSlotWithoutCard(actor, spell, level, activity) {
  return enqueue(`after-cast:${actor.uuid}`, () => answerCast(castWithoutCard(actor, spell, level, activity), null, rule => rule.slot === "spent"));
}

async function onUsage(message) {
  if ( !startsCast(message.flags?.[MODULE_ID]) ) return;
  const cast = castOf(message);
  if ( !cast ) return noStrikeFor(message);
  await answerCast(cast, message, rule => !rule.via);   // `via`: carried by an effect the creature bears, read below
  await offerEffectHitDice(cast, message).catch(err => { logQuiet(err); log(`Hit Dice after ${cast.spell.name}: ${err.message}`); });
}

export function registerAfterCast() {
  registerEffectHitDice(onSlotWithoutCard);
  route("createChatMessage", message => {
    if ( message.type !== "usage" ) return;
    return enqueue(`after-cast:${message.id}`, () => onUsage(message));
  }, { executor: true, label: "after casting one's own spell: nothing offered" });
}
