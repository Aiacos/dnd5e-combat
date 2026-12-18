/**
 * After the use of an item (content key `afterItem`, Heroes of Faerun lot F4): a feature that follows what its bearer just used — "when you
 * use your Second Wind…", "when you give a Bardic Inspiration die with a Bonus Action…", "right after you cast Divine Smite…". Wider
 * than `afterCast` (core/spells/after-cast.mjs), which reads spells only. The rule names the item used, and the activities of the bearer's
 * feature that are OFFERED (the owner is asked, "No" first), each with who it is used on.
 *
 *   afterItem: rule | rule[]
 *   rule = {
 *     items         identifiers of the item used (dnd5e identifier: "second-wind", "divine-smite")
 *     used?         only these activities of the item used (Second Wind's healing, not Tactical Mind's use of it)
 *     castTime?     "action", "bonus" or "reaction", or a list: the activation of the activity used
 *     offers        { <activity id>: target }: the feature's activities offered, one question for the list
 *     places?       activities (among the offers) whose own effects are placed on the creatures they are used on, once used: for the kinds
 *                   dnd5e does not apply by itself (a check: Dao's Crush places Grappled and Restrained on the smite's target)
 *     oncePerTurn?  true: the rule offers at most once per turn (any creature's turn; no limit outside a combat)
 *   }
 *   target = "self" | "usedTarget" (the target of the item used) | "creature" (another creature seen within the activity's range, chosen)
 *          | "usedTarget+creature" (the target, and one more creature chosen) | "picked" (the creatures ticked in a list, none preticked)
 *          | "usedTarget+picked" (the target, and the creatures ticked)
 *
 * Pure: no dependency on Foundry. What was used is described by the adapter (adapter/items/after-item.mjs, `useOfMessage`).
 */

import { isId, isObject } from "../content/shared.mjs";

export const AFTER_ITEM_TARGETS = Object.freeze(["self", "usedTarget", "creature", "usedTarget+creature", "picked", "usedTarget+picked"]);
export const AFTER_ITEM_TIMES = Object.freeze(["action", "bonus", "reaction"]);
const RULE_KEYS = Object.freeze(["items", "used", "castTime", "offers", "places", "oncePerTurn"]);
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
    if ( !nameList(r.items) ) errors.push(`${p}.items: a list of item identifiers`);
    if ( ("used" in r) && !(Array.isArray(r.used) && r.used.length && r.used.every(isId)) ) errors.push(`${p}.used: a list of activity ids`);
    if ( ("castTime" in r) && !(listOf(r.castTime).length && listOf(r.castTime).every(t => AFTER_ITEM_TIMES.includes(t))) ) errors.push(`${p}.castTime: ${AFTER_ITEM_TIMES.join(", ")} (one or a list)`);
    if ( !isObject(r.offers) || !Object.keys(r.offers).length || !Object.entries(r.offers).every(([id, t]) => isId(id) && AFTER_ITEM_TARGETS.includes(t)) ) {
      errors.push(`${p}.offers: { <activity id>: ${AFTER_ITEM_TARGETS.join(" | ")} }`);
    }
    if ( ("places" in r) && !(Array.isArray(r.places) && r.places.length && r.places.every(id => isId(id) && isObject(r.offers) && (id in r.offers))) ) errors.push(`${p}.places: a list of activity ids among the offers`);
    if ( ("oncePerTurn" in r) && (r.oncePerTurn !== true) ) errors.push(`${p}.oncePerTurn: true or absent`);
  });
  return errors;
}

/**
 * Does this use answer the rule?
 * @param {object} rule
 * @param {{id: string, activity: string|null, castTime: string|null}} use  The item used (identifier), the activity, its activation.
 */
export function afterItemMatches(rule, use) {
  if ( !rule || !use?.id || !listOf(rule.items).includes(use.id) ) return false;
  if ( rule.used && !rule.used.includes(use.activity) ) return false;
  const times = listOf(rule.castTime);
  if ( times.length && !times.includes(use.castTime) ) return false;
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
export const asksCreature = target => ["creature", "usedTarget+creature"].includes(target);
