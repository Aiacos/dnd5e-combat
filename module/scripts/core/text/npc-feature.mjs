/**
 * What the engine reads in play for an NPC feature, asked before the feature exists: a tool that builds a creature from a text
 * (a stat block pasted by the GM) shows which of its features the engine already plays from their text, so that it never
 * proposes those again as rules. The answer is the NPC text layer (core/monsters/monster-layer.mjs) the engine merges under any other
 * content of a feature carried by an NPC, plus what the engine handles by itself in its code (a creature's Multiattack, its
 * Legendary Resistance).
 *
 * Pure: plain data in, plain data out.
 */

import { monsterTextLayer } from "../monsters/monster-layer.mjs";
import { isMultiattackId } from "../monsters/multiattack.mjs";
import { plainText } from "../monsters/monster-text.mjs";
import { detectLanguage } from "./normalize.mjs";

/**
 * @param {object} input
 * @param {string} input.html            the feature's description, as it will be on the item (its ENGLISH text: the layer reads
 *                                       English only)
 * @param {string|null} [input.identifier]  the feature's identifier
 * @param {string} [input.name]          the feature's name
 * @param {object[]} [input.activities]  its activities, as plain data (see core/monsters/monster-layer.mjs `monsterTextLayer`)
 * @param {object[]} [input.effects]     its effects, as plain data
 * @returns {{entry: object|null, keys: string[], handled: string[], english: boolean}}
 *   `entry`: the content the text layer gives the feature on an NPC (null: nothing); `keys`: its keys; `handled`: what the
 *   engine plays in its own code for this feature (`multiattack`, `legendaryResistance`); `english`: the text is read as English
 *   (when false, the layer reads nothing and the caller should say so).
 */
export function readsText({ html="", identifier=null, name="", activities=[], effects=[] }={}) {
  const plain = plainText(html);
  const english = detectLanguage(plain).language !== "fr";
  const entry = (html && english) ? monsterTextLayer({ html, identifier, activities, effects }) : null;
  const handled = [];
  if ( isMultiattackId(identifier) || /^(?:Multiattack|Multiattaque|Attaques? multiples?)\b/i.test(name) ) handled.push("multiattack");
  if ( /(?:^|-)legendary-resistance(?:-|$)|(?:^|-)resistance-legendaire(?:-|$)/.test(String(identifier ?? ""))
    || /^(?:Legendary Resistance|Résistance légendaire)\b/i.test(name) ) handled.push("legendaryResistance");
  return { entry, keys: entry ? Object.keys(entry) : [], handled, english };
}
