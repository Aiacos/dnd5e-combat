/**
 * After the use of an item (content key `afterItem`, Heroes of Faerun lot F4): a feature that follows what its bearer just used — "when you
 * use your Second Wind…", "when you give a Bardic Inspiration die with a Bonus Action…", "right after you cast Divine Smite…". Wider
 * than `afterCast` (core/spells/after-cast.mjs), which reads spells only. The rule names the item used, and the activities of the bearer's
 * feature that are OFFERED (the owner is asked, "No" first), each with who it is used on.
 *
 *   afterItem: rule | rule[]
 *   rule = {
 *     items         identifiers of the item used (dnd5e identifier: "second-wind", "divine-smite")
 *     spends?       { item, min }: instead of `items`, the rule fires when the use spends at least `min` uses of the item named (the Font of Magic's
 *                   sorcery points: Spellfire Burst). What counts is settled by core/items/spend-pending.mjs
 *     used?         only these activities of the item used (Second Wind's healing, not Tactical Mind's use of it)
 *     castTime?     "action", "bonus" or "reaction", or a list: the activation of the activity used
 *     ask?          false: taken with no question (a feature that always applies: Hunter's Rime's temporary Hit Points); "self" / "usedTarget" offers only
 *     offers        { <activity id>: target }: the feature's activities offered, one question for the list
 *     places?       activities (among the offers) whose own effects are placed on the creatures they are used on, once used: for the kinds
 *                   dnd5e does not apply by itself (a check or a teleport: Dao's Crush places Grappled and Restrained on the smite's target)
 *     strikes?      activities (among the offers) whose chosen creatures each get an attack by their Reaction, once used (Rallying Surge): the
 *                   Commander's Strike way (runtime/items/after-item-orders.mjs)
 *     ally?         { activity, teleport, ends }: once that activity is used, the creature that received the die may use its own Reaction (core/items/ally-reaction.mjs)
 *   }
 *   target = "self" | "usedTarget" (the target of the item used) | "creature" (another creature seen within the activity's range, chosen)
 *          | "selfOrCreature" (the bearer, or a creature seen within range, chosen: the bearer first)
 *          | "usedTarget+creature" (the target, and one more creature chosen) | "picked" (the creatures ticked in a list, none preticked)
 *          | "usedTarget+picked" (the target, and the creatures ticked)
 *
 * Pure: no dependency on Foundry. What was used is described by the adapter (adapter/items/after-item.mjs, `useOfMessage`).
 */

import { isId, isObject } from "../content/shared.mjs";
import { validateAlly } from "./ally-reaction.mjs";

export const AFTER_ITEM_TARGETS = Object.freeze(["self", "usedTarget", "creature", "selfOrCreature", "usedTarget+creature", "picked", "usedTarget+picked"]);
export const AFTER_ITEM_TIMES = Object.freeze(["action", "bonus", "reaction"]);
const RULE_KEYS = Object.freeze(["items", "spends", "used", "castTime", "ask", "offers", "places", "strikes", "ally"]);
const listOf = v => (v === undefined) ? [] : [v].flat();

/** The rules of an `afterItem` value, always a list. */
export function afterItemRules(value) {
  if ( value === undefined || value === null ) return [];
  return [value].flat().filter(isObject);
}

/** The errors of an `afterItem` value. Empty = valid. */
export function validateAfterItem(value, at="") {
  const rules = [value].flat();
  if ( !rules.length || !rules.every(isObject) ) return [`${at}afterItem: a rule { items, offers } or a list of them`];
  const errors = [];
  rules.forEach((r, i) => {
    const p = `${at}afterItem${Array.isArray(value) ? `[${i}]` : ""}`;
    for ( const key of Object.keys(r) ) if ( !RULE_KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${RULE_KEYS.join(", ")})`);
    const nameList = v => Array.isArray(v) && v.length && v.every(s => (typeof s === "string") && s) && (new Set(v).size === v.length);
    if ( "spends" in r ) {
      const sp = r.spends;
      if ( "items" in r ) errors.push(`${p}: items or spends, not both`);
      if ( "used" in r ) errors.push(`${p}.used: only with items`);
      if ( !isObject(sp) || (typeof sp.item !== "string") || !sp.item || !Number.isInteger(sp.min) || (sp.min < 1)
        || Object.keys(sp).some(k => !["item", "min"].includes(k)) ) errors.push(`${p}.spends: { item: <identifier>, min: <1 or more> }`);
    }
    else if ( !nameList(r.items) ) errors.push(`${p}.items: a list of item identifiers`);
    if ( ("used" in r) && !(Array.isArray(r.used) && r.used.length && r.used.every(isId)) ) errors.push(`${p}.used: a list of activity ids`);
    if ( ("castTime" in r) && !(listOf(r.castTime).length && listOf(r.castTime).every(t => AFTER_ITEM_TIMES.includes(t))) ) errors.push(`${p}.castTime: ${AFTER_ITEM_TIMES.join(", ")} (one or a list)`);
    if ( ("ask" in r) && !((r.ask === false) && isObject(r.offers) && Object.values(r.offers).every(t => ["self", "usedTarget"].includes(t))) ) errors.push(`${p}.ask: only false, with "self" or "usedTarget" offers`);
    if ( !isObject(r.offers) || !Object.keys(r.offers).length || !Object.entries(r.offers).every(([id, t]) => isId(id) && AFTER_ITEM_TARGETS.includes(t)) ) {
      errors.push(`${p}.offers: { <activity id>: ${AFTER_ITEM_TARGETS.join(" | ")} }`);
    }
    if ( ("strikes" in r) && !(Array.isArray(r.strikes) && r.strikes.length && r.strikes.every(id => isId(id) && isObject(r.offers) && (id in r.offers))) ) errors.push(`${p}.strikes: a list of activity ids among the offers`);
    if ( "ally" in r ) errors.push(...validateAlly(r.ally, r.offers, `${p}.`));
    if ( ("places" in r) && !(Array.isArray(r.places) && r.places.length && r.places.every(id => isId(id) && isObject(r.offers) && (id in r.offers))) ) errors.push(`${p}.places: a list of activity ids among the offers`);
  });
  return errors;
}

/**
 * Does this use answer the rule?
 * @param {object} rule
 * @param {{id: string, activity: string|null, castTime: string|null, paid?: string|null, spent?: Object<string, number>}} use  The item used (identifier), the activity, its
 *   activation, the cost really paid when known (`costPaid`: in a combat, the Bonus Action an Inspiration given through a test aid does not take),
 *   and the uses it spent by item identifier (`spent`, settled by core/items/spend-pending.mjs).
 */
export function afterItemMatches(rule, use) {
  if ( !rule || !use?.id ) return false;
  if ( rule.spends ) { if ( !((use.spent?.[rule.spends.item] ?? 0) >= rule.spends.min) ) return false; }
  else if ( !listOf(rule.items).includes(use.id) ) return false;
  if ( rule.used && !rule.used.includes(use.activity) ) return false;
  const times = listOf(rule.castTime);
  if ( times.length && !times.includes(use.paid ?? use.castTime) ) return false;
  return true;
}

/** The activities a rule offers with their target, in the rule's order: `[[activity id, target]]`. */
export function offeredActivities(rule) {
  return Object.entries(rule?.offers ?? {});
}

/** Does this target need the target of the item used (a smite's, a heal's)? */
export const needsUsedTarget = target => ["usedTarget", "usedTarget+creature", "usedTarget+picked"].includes(target);
/** Does this target ask for a list of creatures? */
export const asksList = target => ["picked", "usedTarget+picked"].includes(target);
/** Does this target ask for one more creature? */
export const asksCreature = target => ["creature", "selfOrCreature", "usedTarget+creature"].includes(target);
/** Does this target let the bearer be the one chosen (the bearer first in the list)? */
export const includesSelf = target => ["self", "selfOrCreature"].includes(target);

/**
 * The cost a usage card really took, read from the spending the engine wrote on it (`flags.dnd5e-combat.spent`: the turn budget before and
 * after). "free" when nothing was spent; null when no spending is recorded (outside a combat, or not written yet).
 * @param {{before?: object, after?: object}|null|undefined} spent
 * @returns {"action"|"bonus"|"reaction"|"free"|null}
 */
export function costPaid(spent) {
  if ( !spent?.before || !spent?.after ) return null;
  for ( const cost of AFTER_ITEM_TIMES ) if ( (Number(spent.after[cost]) || 0) < (Number(spent.before[cost]) || 0) ) return cost;
  return "free";
}

/**
 * What the GM accepts of the answer of the one who decides (a client's reply is never applied as given): the activity must be one the rule
 * places, and each creature must be one the GM itself finds legitimate for the target mode.
 * @param {object} rule
 * @param {{done?: boolean, activity?: string, tokens?: string[]}|null} answer
 * @param {{self?: string|null, used?: string|null, others?: Set<string>, limit?: number}} allowed  The legitimate creatures (uuids), read by the GM.
 * @returns {{activity: string, tokens: string[]}|null}  Null when nothing is to be placed.
 */
export function acceptedAnswer(rule, answer, allowed) {
  if ( !answer?.done || ![...(rule?.places ?? []), ...(rule?.strikes ?? [])].includes(answer.activity) || !Object.hasOwn(rule.offers ?? {}, answer.activity) ) return null;
  const { self=null, used=null, others=new Set(), limit=0 } = allowed ?? {};
  const tokens = [];
  let more = 0;
  for ( const uuid of new Set(Array.isArray(answer.tokens) ? answer.tokens : []) ) {
    if ( (typeof uuid !== "string") || !uuid ) continue;
    if ( (uuid === self) || (uuid === used) ) tokens.push(uuid);
    else if ( others.has(uuid) && (more < limit) ) { tokens.push(uuid); more++; }
  }
  return { activity: answer.activity, tokens };
}

/**
 * Was the activity of an answer really used? The answer of a client says it was; the GM believes it only when a usage card for that very
 * activity of that item appeared since the question (a card it did not know before).
 * @param {Array<{id: string, item: string|null, activity: string|null}>} cards  The usage cards of the actor now.
 * @param {Set<string>} known  The ids of the cards the actor had when the question was asked.
 * @param {{item: string, activity: string}} wanted  The item (uuid) and the activity (id) the answer names.
 * @returns {boolean}
 */
export function usedSince(cards, known, wanted) {
  return (cards ?? []).some(c => !known.has(c.id) && (c.item === wanted.item) && (c.activity === wanted.activity));
}

/**
 * Who answers an offer: the owner's player when another client than this one is connected for that actor, else this client; after a player was
 * asked and the question failed (timeout, disconnection, an error once the activity may have run there), nobody — asking this GM too could spend
 * the use twice.
 * @param {string|null} ownerId  The connected player who decides for the actor (null: the engine's own client).
 * @param {string} selfId        This client's user.
 * @param {boolean} [failed]     The player was asked and the question failed.
 * @returns {"player"|"here"|"stop"}
 */
export function whoAnswers(ownerId, selfId, failed=false) {
  if ( !ownerId || (ownerId === selfId) ) return "here";
  return failed ? "stop" : "player";
}
