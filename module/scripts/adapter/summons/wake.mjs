/**
 * Heroes of Faerun F3: a summon whose creature arrives Unconscious until it is wound up (`summon.wakes`, Domestic Wonder). The summoning
 * is the winding: the Unconscious state the creature's own traits carry is switched off on the token that was just placed.
 */

import { summonRuleOf } from "../content/content.mjs";
import { summonItemOf } from "./summons.mjs";

/**
 * Switches off the Unconscious effects the summoned creature's own items transfer to it, when its summoning item says it wakes it.
 * @param {TokenDocument} tokenDoc  The token the summon just placed.
 * @returns {Promise<string[]>}  The names of the effects switched off.
 */
export async function wakeSummon(tokenDoc) {
  if ( summonRuleOf(summonItemOf(tokenDoc))?.wakes !== true ) return [];
  const woken = [];
  for ( const item of tokenDoc.actor?.items ?? [] ) {
    const effects = item.effects.filter(e => e.transfer && !e.disabled && e.statuses?.has("unconscious"));
    if ( !effects.length ) continue;
    await item.updateEmbeddedDocuments("ActiveEffect", effects.map(e => ({ _id: e.id, disabled: true })));
    woken.push(...effects.map(e => e.name));
  }
  return woken;
}
