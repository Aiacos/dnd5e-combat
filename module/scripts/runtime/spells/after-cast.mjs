/**
 * After casting one's own spell (content key `afterCast`, core/spells/after-cast.mjs; Arcana Unleashed lot 3, family F1). On the active
 * GM, at the usage message of a spell: each item of the caster that carries a matching rule either regains one expended use, or
 * offers its activity to the caster's owner ("No" first) — or plays it without asking (`ask: false`) — on the caster, on one of
 * the spell's targets, or on a creature the caster sees within the activity's range. `scaling: "slot"` uses it at the slot's level,
 * `healBonus: "slot"` adds that level to its healing.
 * The activity's use is dnd5e's: its consumption (uses, Channel Divinity, Hit Dice) is paid there, its card and animation shown to
 * everyone.
 */

import { MODULE_ID } from "../../constants.mjs";
import { afterCastRules, afterCastAction, startsCast, afterCastActivities, scalingFor, healBonusFor, healBonusRoll, rolledActivity } from "../../core/spells/after-cast.mjs";
import { castOf, afterCastCandidates } from "../../adapter/spells/after-cast.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { maximizeDialogConfig } from "../../adapter/damage/maximize.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, loc } from "../shared.mjs";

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

async function offer(item, rule, cast, message, action) {
  const activities = afterCastActivities(rule).map(id => item.system.activities?.get(id)).filter(a => a && (usesLeftFor(a) > 0));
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
    const answer = await askChoice(cast.actor, {
      actor: cast.actor.uuid, item: item.name,
      prompt: loc("AfterCast.Question", { item: item.name, activity: (activities.length > 1) ? item.name : (activity.name || item.name), spell: cast.spell.name }),
      // "No" on a question about the caster itself, "Nobody" when creatures are offered.
      options: [{ id: "no", label: loc(self ? "AfterCast.No" : "Balayage.Non") }, ...options]
    });
    if ( self ) {
      activity = activities.find(a => a.id === answer?.id) ?? null;
      chosen = activity ? candidates[0] : null;
    } else chosen = candidates.find(t => t.uuid === answer?.id) ?? null;
  }
  if ( !chosen || !activity ) return;
  log(`${item.name}: ${activity.name || activity.id} after ${cast.spell.name}, on ${chosen.name}`);
  await useOn(activity, chosen, rule, cast).catch(err => console.error(`${MODULE_ID} | ${item.name}`, err));
}

async function onUsage(message) {
  if ( !startsCast(message.flags?.[MODULE_ID]) ) return;
  const cast = castOf(message);
  if ( !cast ) return;
  for ( const item of Array.from(cast.actor.items) ) {
    for ( const rule of afterCastRules(contentOf(item).entry?.afterCast) ) {
      const action = afterCastAction(rule, cast);
      if ( !action ) continue;
      if ( action === "regain" ) {
        if ( await regainUse(item, cast) ) log(`${item.name}: a use regained (${cast.spell.name})`);
        continue;
      }
      await offer(item, rule, cast, message, action);
    }
  }
}

export function registerAfterCast() {
  route("createChatMessage", message => {
    if ( message.type !== "usage" ) return;
    return enqueue(`after-cast:${message.id}`, () => onUsage(message));
  }, { executor: true, label: "after casting one's own spell: nothing offered" });
}
