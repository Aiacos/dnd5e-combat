/**
 * §72: the contest (key `contest`) — what touches dnd5e: the item's rule, the skill checks, the applied effect.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { bestSkill } from "../../core/rolls/contest.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { applyEffectsToToken } from "./saves.mjs";

/** The `contest` rule that applies to this activity, or null. */
export function contestOf(activity) {
  const rule = activity?.item ? contentOf(activity.item).entry?.contest : null;
  if ( !rule || (rule.activity && (rule.activity !== activity.id)) ) return null;
  return rule;
}

/** An actor's total skill bonuses, by key (`system.skills.<clé>.total`). */
const skillBonuses = actor => Object.fromEntries(Object.entries(actor?.system?.skills ?? {}).map(([k, s]) => [k, Number(s?.total) || 0]));

/**
 * An actor's skill check, with no dialog (the best among `skills`). Returns `{ skill, total }`, or null.
 * @param {Actor5e} actor
 * @param {string[]} skills
 * @param {(roll: Function) => Promise<Roll[]>} [settle]  Makes the roll and gives it back once what follows the die is over (ROL-190).
 */
export async function rollContestSkill(actor, skills, settle=roll => roll()) {
  const skill = bestSkill(skillBonuses(actor), skills);
  if ( !actor || !skill ) return null;
  const rolls = await settle(() => actor.rollSkill({ skill }, { configure: false }));
  const total = rolls?.[0]?.total;
  return Number.isFinite(total) ? { skill, total } : null;
}

/** The active player who owns this actor (not a GM), or null. */
export function playerOwnerOf(actor) {
  return game.users.find(u => u.active && !u.isGM && actor?.testUserPermission?.(u, "OWNER")) ?? null;
}

/**
 * `exclusive`: the effects that the same item from the same author placed on the scene's other actors, `[{ actor, ids }]`. Items are
 * compared by uuid: a use works on a clone of the item (dnd5e, documents/activity/mixin.mjs:229), never the sheet's own object.
 */
function earlierWins(activity, targetToken, rule) {
  if ( !rule.exclusive ) return [];
  return [...(targetToken.parent?.tokens ?? [])].filter(token => token !== targetToken).map(token => ({ actor: token.actor,
    ids: (token.actor?.effects ?? []).filter(e => originItemOf(e)?.uuid === activity.item.uuid).map(e => e.id) })).filter(({ ids }) => ids.length);
}

/** May this client write everything a win changes: the target, and the creatures an `exclusive` effect leaves? */
export const mayApplyWin = (activity, targetToken, rule) =>
  [targetToken.actor, ...earlierWins(activity, targetToken, rule).map(({ actor }) => actor)].every(actor => actor.isOwner);

/**
 * Applies the won effect to the target; `exclusive`: first removes those that the same item from the same author placed on other
 * actors in the scene ("until it successfully uses this feature against a different target").
 * Returns the number of effects applied.
 */
export async function applyContestWin(usageMessage, activity, targetToken, rule) {
  for ( const { actor, ids } of earlierWins(activity, targetToken, rule) ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  const applied = await applyEffectsToToken(usageMessage, targetToken.uuid, [{ id: rule.effect, activity: activity.uuid }]);
  return applied.length;
}

/** Chat announcement: the two rolls and the outcome. */
export function announceContest({ actor, target, mine, theirs, outcome, item }) {
  const label = k => CONFIG.DND5E.skills?.[k]?.label ?? k;
  const verdict = game.i18n.localize(`DND5ECOMBAT.Opposition.${outcome === "win" ? "Gagne" : (outcome === "tie" ? "Egalite" : "Perdu")}`);
  return ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: `<p><strong>${item.name}</strong> — ${theirs.fixed
      ? game.i18n.format("DND5ECOMBAT.Opposition.ResumeDD", { name: actor.name, skill: label(mine.skill), total: mine.total,
        target: target.name, dc: theirs.total })
      : game.i18n.format("DND5ECOMBAT.Opposition.Resume", { name: actor.name, skill: label(mine.skill), total: mine.total,
        target: target.name, against: label(theirs.skill), theirs: theirs.total })}</p><p>${verdict}</p>`,
    flags: { [MODULE_ID]: { contest: { item: item.uuid, target: target.uuid, mine: mine.total, theirs: theirs.total, outcome } } }
  });
}
