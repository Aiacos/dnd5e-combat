/**
 * After the use of an item (content key `afterItem`, core/items/after-item.mjs), read in Foundry: what was used (from a usage message, or
 * from the Core's own Divine Smite, which makes no usage message), and who an activity can be used on.
 *
 * Checked in dnd5e 6.1: a usage message (`type: "usage"`) names its activity (`getAssociatedActivity`) and item; `system.targets` holds
 * the targets the user had (data/chat-message/usage-message-data.mjs).
 */

import { identifierOf } from "../content/content.mjs";
import { speakerTokenOf } from "../turn/turn.mjs";
import { pickCandidates, pickTargetsOf } from "../areas/pick-targets.mjs";
import { asksList, asksCreature, needsUsedTarget, includesSelf } from "../../core/items/after-item.mjs";
import { afterCastCandidates } from "../spells/after-cast.mjs";

/** The tokens of a usage message's targets. */
function targetTokens(message) {
  return (message?.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })).filter(t => t?.actor);
}

/**
 * What a usage message used, for `afterItemMatches`; null when it is not the use of an item with an actor.
 * @returns {{id: string, activity: string|null, castTime: string|null, item: Item, actor: Actor, token: TokenDocument|null, targets: TokenDocument[], message?: ChatMessage}|null}
 */
export function useOfMessage(message) {
  if ( message?.type !== "usage" ) return null;
  const activity = message.getAssociatedActivity?.() ?? null;
  const item = activity?.item ?? message.getAssociatedItem?.() ?? null;
  const actor = message.getAssociatedActor?.() ?? activity?.actor ?? null;
  const id = item ? identifierOf(item).id : null;
  if ( !item || !actor || !id ) return null;
  return { id, activity: activity?.id ?? null, castTime: activity?.activation?.type ?? null, item, actor,
    token: speakerTokenOf(message), targets: targetTokens(message), message };
}

/** The usage cards an actor has now, as `{ id, item (uuid), activity (id) }`: what the GM checks a player's answer against. */
export function usageCardsOf(actor) {
  return game.messages.filter(m => (m.type === "usage") && (m.getAssociatedActor?.() === actor))
    .map(m => ({ id: m.id, item: (m.getAssociatedItem?.() ?? m.getAssociatedActivity?.()?.item)?.uuid ?? null, activity: m.getAssociatedActivity?.()?.id ?? null }));
}

/**
 * The Core's own Divine Smite (no usage message: the slot is spent apart): the same description, a Bonus Action, the creature hit as the target.
 * @param {Item} item        The smite spell used.
 * @param {TokenDocument} source  The one who struck.
 * @param {TokenDocument} target  The creature hit.
 */
export function useOfSmite(item, source, target) {
  return { id: identifierOf(item).id, activity: null, castTime: "bonus", item, actor: item.actor, token: source, targets: target ? [target] : [] };
}

/**
 * Another creature the user sees within the activity's range (the activity's own reach, the user's line of sight). The targets of the use that
 * triggers the offer are left out only when the mode takes them as its own ("usedTarget+creature": the smite's target is already in); a mode
 * that just asks for a creature ("creature", "selfOrCreature") may name them (Radiant Burst on the target of the spell).
 * @returns {TokenDocument[]}
 */
export function creaturesNear(activity, use, mode="creature") {
  const taken = new Set(needsUsedTarget(mode) ? use.targets.map(t => t.uuid) : []);
  return afterCastCandidates({ target: "creature" }, { token: use.token, actor: use.actor }, activity, null)
    .filter(t => (t !== use.token) && !taken.has(t.uuid));
}

/**
 * The creatures a list offers for a "picked" target: those within the rule of the activity's `pickTargets`, none preticked, the first
 * target of the use left out (it takes part anyway).
 * @returns {{creatures: TokenDocument[], max: number|null, distances: Map<string, number>, units: string}}
 */
export function pickableFor(activity, use, { withoutTarget=false }={}) {
  // Centred on the token of the use (the GM's viewed canvas must not decide), as the player's own list is.
  const { creatures, max, units } = pickCandidates(activity, { origin: use.token ?? null });
  const taken = new Set(withoutTarget ? use.targets.map(t => t.uuid) : []);
  // A rule that says "allies" offers no enemy in the list (the list holds every creature of the emanation).
  const alliesOnly = pickTargetsOf(activity)?.check === "allies";
  const kept = creatures.filter(c => !taken.has(c.token.uuid) && !(alliesOnly && c.enemy));
  return { creatures: kept.map(c => c.token), max, units, distances: new Map(kept.map(c => [c.token.uuid, c.distance])),
    enemy: new Map(kept.map(c => [c.token.uuid, c.enemy])) };
}

/**
 * The creatures the GM itself finds legitimate for an offer of this target mode (what the one who decides may name in his answer): the bearer
 * for "self", the target of the item used, and — for a chosen creature or a ticked list — those the same reading of the scene gives.
 * @returns {{self: string|null, used: string|null, others: Set<string>, limit: number}}
 */
export function allowedFor(activity, mode, use) {
  const others = new Set();
  let limit = 0;
  if ( asksCreature(mode) ) { creaturesNear(activity, use, mode).forEach(t => others.add(t.uuid)); limit = 1; }
  if ( asksList(mode) ) {
    const list = pickableFor(activity, use, { withoutTarget: mode === "usedTarget+picked" });
    list.creatures.forEach(t => others.add(t.uuid));
    limit = list.max ?? Infinity;
  }
  return { self: includesSelf(mode) ? (use.token?.uuid ?? null) : null, used: needsUsedTarget(mode) ? (use.targets[0]?.uuid ?? null) : null, others, limit };
}

/**
 * Lot F8-A: does the actor have a spell slot of the level a `spellSlots` consumption target asks for or higher (Frozen Haunt's "Expend Slot":
 * a level 4+ slot)? Pact Magic slots count. An activity that asks for no slot is not concerned (true).
 * @param {Activity} activity
 * @returns {boolean}
 */
export function slotAvailableFor(activity) {
  const targets = (activity?.consumption?.targets ?? []).filter(t => t.type === "spellSlots");
  if ( !targets.length ) return true;
  const spells = activity.actor?.system?.spells ?? {};
  return targets.every(t => {
    const min = Number(t.target) || 1;
    return Object.entries(spells).some(([key, slot]) => {
      const level = (key === "pact") ? Number(slot?.level) : Number(key.match(/^spell(\d+)$/)?.[1]);
      return (level >= min) && (Number(slot?.value) > 0);
    });
  });
}

/**
 * Lot F8-A: a "forward" activity is the way to pay differently for the activity it forwards to (dnd5e): offered only when the plain way is closed
 * — the forwarded activity's own uses are spent — and the other payment (the slot) is there. Frozen Haunt: "Adopt Form" costs the feature's use;
 * once spent, "Expend Slot & Adopt Form" is what is offered. Any other kind of activity: true.
 * @param {Activity} activity
 * @param {function(Activity): number} usesLeft  The uses left of an activity (runtime/items/after-item-offer.mjs).
 * @returns {boolean}
 */
export function forwardOffered(activity, usesLeft) {
  if ( activity?.type !== "forward" ) return true;
  const linked = activity.item?.system?.activities?.get(activity.activity?.id);
  return !!linked && !(usesLeft(linked) > 0) && slotAvailableFor(activity);
}
