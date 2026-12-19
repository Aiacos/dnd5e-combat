/**
 * At the first Initiative of a combatant (content key `atInitiative`, Heroes of Faerûn lot F6): a feature whose activity is OFFERED when its
 * bearer rolls Initiative — "when you roll Initiative, you can choose creatures you can see…". The offer is the one of `afterItem`
 * (core/items/after-item.mjs: the owner is asked on his own client, the list of creatures is itself the question, the GM checks what the
 * answer names); here the moment is the combatant's first Initiative, and nothing was used before.
 *
 *   atInitiative: rule | rule[]
 *   rule = {
 *     offers    { <activity id>: target }: the feature's activities offered; target = "self" | "creature" | "picked" (a list of
 *               creatures ticked, none preticked; the list's own limits are the activity's `pickTargets`)
 *     able?     true: nothing is offered to a combatant who is Incapacitated (or in a condition that makes it so)
 *     inspires? true: the creatures the answered activity reached, once the GM has checked them, receive Heroic Inspiration (a character
 *               who already has it receives nothing more)
 *   }
 *
 * Pure: no dependency on Foundry.
 */

import { isId, isObject } from "../content/shared.mjs";
import { INCAPACITATING } from "../effects/conditions.mjs";
import { acceptedAnswer } from "../items/after-item.mjs";

/** The targets an initiative offer takes: the ones of `afterItem` that need no item used before. */
export const AT_INITIATIVE_TARGETS = Object.freeze(["self", "creature", "picked"]);
const RULE_KEYS = Object.freeze(["offers", "able", "inspires"]);

/** The rules of an `atInitiative` value, always a list. */
export function atInitiativeRules(value) {
  if ( value === undefined || value === null ) return [];
  return [value].flat().filter(isObject);
}

/** The errors of an `atInitiative` value. Empty = valid. */
export function validateAtInitiative(value, at="") {
  const rules = [value].flat();
  if ( !rules.length || !rules.every(isObject) ) return [`${at}atInitiative: a rule { offers } or a list of them`];
  const errors = [];
  rules.forEach((r, i) => {
    const p = `${at}atInitiative${Array.isArray(value) ? `[${i}]` : ""}`;
    for ( const key of Object.keys(r) ) if ( !RULE_KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${RULE_KEYS.join(", ")})`);
    if ( !isObject(r.offers) || !Object.keys(r.offers).length || !Object.entries(r.offers).every(([id, t]) => isId(id) && AT_INITIATIVE_TARGETS.includes(t)) ) {
      errors.push(`${p}.offers: { <activity id>: ${AT_INITIATIVE_TARGETS.join(" | ")} }`);
    }
    if ( ("able" in r) && (r.able !== true) ) errors.push(`${p}.able: true or absent`);
    if ( ("inspires" in r) && (r.inspires !== true) ) errors.push(`${p}.inspires: true or absent`);
  });
  return errors;
}

/**
 * Is the offer due for this combatant? False when the rule asks for an able combatant and it is Incapacitated (or Stunned, Paralyzed, Petrified,
 * Unconscious, dead).
 * @param {object} rule
 * @param {{statuses: string[]}} combatant
 */
export function initiativeOfferDue(rule, { statuses }) {
  if ( !rule?.able ) return true;
  return !INCAPACITATING.some(s => (statuses ?? []).includes(s));
}

/**
 * What the GM accepts of the owner's answer to an initiative offer: the creatures its own reading of the scene allows, each once (the same
 * check as `afterItem`'s `places`, for every activity the rule offers).
 * @param {object} rule
 * @param {{done?: boolean, activity?: string, tokens?: string[]}|null} answer
 * @param {{self?: string|null, others?: Set<string>, limit?: number}} allowed  The legitimate creatures (uuids), read by the GM.
 * @returns {{activity: string, tokens: string[]}|null}
 */
export function acceptedInitiativeAnswer(rule, answer, allowed) {
  return acceptedAnswer({ offers: rule?.offers, places: Object.keys(rule?.offers ?? {}) }, answer, allowed);
}
