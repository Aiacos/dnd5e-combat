/**
 * #468: Lucky before the die — "when you roll a d20 for a D20 Test, you can spend 1 Luck Point to give yourself Advantage on the roll". A
 * choice of its own in dnd5e's roll window (ui/luck-roll.mjs), next to Advantage / Normal / Disadvantage. Here, the pure rules: which
 * windows, which button of dnd5e the choice stands for, the offer after the roll left out for a roll that already has the point, and the
 * point given back when a requested roll turns out not to be the one that counts.
 *
 * Pure: no dependency on Foundry.
 */

import { FOREIGN_HOOK_NAMES } from "./inline-check.mjs";

/** `CONFIG.Dice.D20Roll.ADV_MODE`. */
const ADVANTAGE = 1;
const DISADVANTAGE = -1;

/**
 * The kind of roll a `rollBonus` rule names (`on`), read from the `hookNames` of dnd5e's roll configuration. A skill or tool check is a
 * check; Initiative, a death save and a Concentration save are not offered here, as after the roll. dnd5e writes « AbilityCheck » for an
 * ability check and « abilityCheck » behind a skill: the case does not count.
 * @param {string[]} hookNames
 * @returns {"attack"|"save"|"check"|null}
 */
export function luckKindOf(hookNames) {
  const names = (Array.isArray(hookNames) ? hookNames : []).map(name => String(name).toLowerCase());
  if ( FOREIGN_HOOK_NAMES.some(name => names.includes(name.toLowerCase())) ) return null;
  if ( names.includes("attack") ) return "attack";
  if ( names.includes("savingthrow") ) return "save";
  return names.includes("abilitycheck") ? "check" : null;
}

/**
 * The button of dnd5e the Luck Point stands for: Advantage; on a roll with Disadvantage, Normal (the two cancel, one d20). Null when the
 * point would add nothing: Advantage already there, Advantage and Disadvantage both, or a d20 whose value is known (Portent).
 *
 * Read as dnd5e reads its default button (`D20RollConfigurationDialog`, `_prepareButtonsContext`), with one case more: a source on the
 * whole configuration (Poisoned on a check) against one on the roll. dnd5e's mode then only says « normal », and a point would be lost.
 * @param {{rolls: object[], advantage?: boolean, disadvantage?: boolean}} config  The configuration of the window.
 * @param {string|null} [defaultButton]   The default button the caller imposes on the window, if any.
 * @returns {{action: "advantage"|"normal", cancels: boolean}|null}
 */
export function luckChoice(config, defaultButton=null) {
  let advantage = defaultButton === "advantage";
  let disadvantage = defaultButton === "disadvantage";
  for ( const { options={} } of config?.rolls ?? [] ) {
    if ( Number.isInteger(options.minimum) && (options.minimum === options.maximum) ) return null;
    if ( defaultButton ) continue;
    const imposed = [ADVANTAGE, DISADVANTAGE].includes(options.advantageMode);
    advantage ||= imposed ? (options.advantageMode === ADVANTAGE) : !!(options.advantage || config.advantage);
    disadvantage ||= imposed ? (options.advantageMode === DISADVANTAGE) : !!(options.disadvantage || config.disadvantage);
  }
  if ( advantage ) return null;
  return disadvantage ? { action: "normal", cancels: true } : { action: "advantage", cancels: false };
}

/**
 * Is this rule a Luck Point its bearer may spend on its own roll of this kind? (`others`: a point for another creature's roll)
 * @param {object} rule   The `rollBonus` of an item.
 * @param {string} kind
 * @param {number} left   What is left to pay with.
 */
export const luckOffered = (rule, kind, left) => (rule?.luck === true) && !rule.others && (rule.on ?? []).includes(kind) && (left > 0);

/**
 * Is this rule to be left out after the roll? One Luck Point per roll: the point spent in the window is already in it. The other rules
 * are offered as before, and so is the point of another creature (`helping`).
 * @param {object} rule
 * @param {{lucky?: boolean, helping?: boolean}} roll
 */
export const luckAlreadySpent = (rule, { lucky=false, helping=false }={}) => lucky && !helping && (rule?.luck === true);

/**
 * Is this requested roll not the one that counts? The GM closed the request before it came, or another roll that still exists holds its
 * line. A line still empty on an open request is not decided; a roll the card holds counts, even when the request is closed afterwards.
 * @param {string} id   The message of the roll.
 * @param {{closed?: boolean, result?: string|null, exists?: boolean}} line  Is the request closed; the roll its line holds; is it in the chat?
 */
export const rollLost = (id, { closed=false, result=null, exists=false }={}) => (result !== id) && (closed || (!!result && exists));

/**
 * The Luck Points to give back, read from the chat, which is the only record: a point is due when the line that says it was paid is there,
 * its roll does not count, and no line says it came back.
 * @param {object[]} flags                    The engine's flags of the chat messages.
 * @param {(roll: string) => boolean} lost    Is the roll with this mark not the one that counts?
 * @returns {{roll: string, activity: string}[]}
 */
export function luckDue(flags, lost) {
  const returned = new Set(flags.map(f => f?.luckReturned).filter(Boolean));
  return flags.map(f => f?.luckSpent).filter(paid => paid && !returned.has(paid.roll) && lost(paid.roll));
}

/** The uses spent once `cost` of them came back, or null when none is spent (a rest since, the GM's edit). */
export const spentAfterReturn = (spent, cost) => (Number(spent) > 0) ? Math.max(0, Number(spent) - (Number(cost) || 1)) : null;
