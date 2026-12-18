/**
 * Heroes of Faerun F5, brick 1: the `takesDamage` reactions paid with a spell slot (`reduce.slot`, core/spells/slot-choice.mjs).
 *  - Song of Defense: the Core spends the chosen slot itself, then rolls the formula at that level, in clear (the Reaction is spent by the
 *    asking side, runtime/engine/reactions.mjs, as for any reduction rolled from a formula).
 *  - Backlash (`slot.cast`): the spell's activity is used with that slot (dnd5e spends it, the card shows the cast, a Counterspell may
 *    answer it), then the Core rolls the formula; `then` offers a second question: the item's other activity, at the same level, against
 *    the creature that dealt the damage, if `then.if` holds (within 60 feet).
 * The reactor's client runs all of it (adapter/engine/reactions.mjs, `handleReactionQuery`): its slots, its dice.
 */

import { MODULE_ID } from "../../constants.mjs";
import { stepsOf, holds } from "../../core/engine/triggers.mjs";
import { slotChoices, atSlotLevel } from "../../core/spells/slot-choice.mjs";
import { factsFor } from "./facts.mjs";
import { askChoice } from "./choices.mjs";
import { logQuiet } from "../../quiet.mjs";

/**
 * One option per slot level the actor can still spend, for each eligible declaration whose `reduce` step has a `slot`.
 * @param {Actor} actor
 * @param {object[]} eligible   Declarations already kept for the window (core/engine/reaction.mjs, `eligibleReactions`).
 * @returns {object[]}
 */
export function slotReactionOptions(actor, eligible) {
  const out = [];
  for ( const d of eligible ) {
    const step = stepsOf(d, "reduce").find(s => s.slot && s.formula);
    if ( !step || !d.item ) continue;
    for ( const { key, level, left } of slotChoices(actor?.system?.spells, step.slot.min) ) {
      out.push({
        activity: step.slot.cast ? `${d.item}.Activity.${step.slot.cast}` : null,
        name: d.name, label: game.i18n.format("DND5ECOMBAT.ReactionEmplacement", { name: d.name, level, left }), img: d.img,
        reduce: true, reduceFormula: atSlotLevel(step.formula, level), damageTypes: d.damageTypes ?? null, free: false, payer: null,
        slot: { key, level },
        usage: step.slot.cast ? { spell: { slot: key } } : null,
        then: step.then ? { activity: `${d.item}.Activity.${step.then.activity}`, if: step.then.if ?? null } : null
      });
    }
  }
  return out;
}

/**
 * The slot of a formula-only option, spent by the Core (Song of Defense). False when it is gone since the window opened.
 * @returns {Promise<boolean>}
 */
export async function spendReactionSlot(actor, slot) {
  const key = slot?.key;
  const left = Number(actor?.system?.spells?.[key]?.value) || 0;
  if ( !key || !(left > 0) ) return false;
  await actor.update({ [`system.spells.${key}.value`]: left - 1 });
  return true;
}

/**
 * `then`: after the cast, the item's other activity, at the slot's level and without a second slot, against the creature that dealt the
 * damage — offered only if `then.if` holds (Backlash: a creature within 60 feet), and only on « Yes » (« No » first).
 * @param {Actor} actor           The reactor.
 * @param {object} option         The chosen option (`then`, `slot`, `name`).
 * @param {string|null} sourceUuid   The token that dealt the damage.
 */
export async function slotFollowUp(actor, option, sourceUuid) {
  const then = option?.then;
  if ( !then || !sourceUuid ) return;
  const source = await fromUuid(sourceUuid);
  const selfToken = actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;
  if ( !source?.actor || (source.actor === actor) ) return;
  const facts = factsFor({ self: actor, selfToken, source: source.actor, sourceToken: source, target: actor, targetToken: selfToken });
  if ( !holds(then.if, facts) ) return;
  const activity = await fromUuid(then.activity);
  if ( !activity || (activity.actor?.uuid !== actor.uuid) ) return;
  // The engine's generic choice window (adapter/engine/choices.mjs): no second Reaction is asked; « No » first, and on no answer.
  const answer = await askChoice(actor, {
    actor: actor.uuid,
    item: option.name ?? "",
    prompt: game.i18n.format("DND5ECOMBAT.ReactionSuite", { item: option.name, activity: activity.name, target: source.name }),
    options: [
      { id: "no", label: game.i18n.localize("DND5ECOMBAT.ReactionSuiteNon"), icon: "fa-solid fa-xmark" },
      { id: "yes", label: game.i18n.localize("DND5ECOMBAT.ReactionSuiteOui"), icon: "fa-solid fa-bolt" }
    ]
  });
  if ( answer?.id !== "yes" ) return;
  source.object?.setTarget(true, { releaseOthers: true });
  await activity.use({ [MODULE_ID]: { confirmed: true }, spell: { slot: option.slot.key }, consume: { spellSlot: false } }, { configure: false },
    { data: { flags: { [MODULE_ID]: { cost: "free" } } } }).catch(logQuiet);
}
