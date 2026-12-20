/**
 * Heroes of Faerun F8, lot B1 (Harper Teamwork, Withering Wordplay): when a creature takes the Help action to assist an ally's attack roll
 * against an enemy, each item of the helper that declares `helpEffect: { effect }` places that effect of the item on the enemy. The effect's
 * own ending (`effectEnds`, `breaksOn`) does the rest. Active GM, called by runtime/attack/help.mjs.
 */
import { contentOf } from "../../adapter/content/content.mjs";
import { placeItemEffect } from "../../adapter/effects/effects.mjs";
import { log } from "../shared.mjs";

/**
 * @param {TokenDocument} helper  The creature taking the Help action.
 * @param {TokenDocument} target  The enemy it distracts.
 */
export async function placeHelpEffects(helper, target) {
  if ( !target?.actor ) return;
  for ( const item of helper.actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.helpEffect;
    if ( !rule ) continue;
    const placed = await placeItemEffect(item, rule.effect, target.actor);
    if ( placed ) log(`${item.name}: ${helper.name}'s Help puts "${placed.name}" on ${target.name}`);
  }
}
