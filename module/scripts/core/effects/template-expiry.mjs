/**
 * An item can carry a timed effect as a TEMPLATE: an effect one of its activities applies (parent = the Item, never in force on the item
 * itself). Some premium items ship such a template with a non-null `start` (`{ time: 0, ... }`), which makes V14's registry track it
 * (`isExpiryTrackable`): on the next world-time advance or combat event it marks `duration.expired`, and dnd5e deletes the effect, so
 * the feature permanently loses what it applies. The copy an activity puts on a target is another document, with its own start.
 * Pure rule, no Foundry: is this update, which marks an effect expired, one to refuse?
 */

/**
 * @param {object} facts
 * @param {boolean} facts.marksExpired     The update sets `duration.expired` to true.
 * @param {boolean} facts.onItem           The effect's parent is an Item.
 * @param {string}  facts.type             The effect type (`base`, `enchantment`...).
 * @param {boolean} facts.appliedEnchantment dnd5e's `isAppliedEnchantment`.
 * @param {boolean} facts.transfer         The effect transfers to the item's actor.
 * @param {boolean} facts.byActivity       One of the item's activities applies this effect.
 * @param {boolean} facts.profileOn        A self-enchantment profile the engine or dnd5e turned on (profile flag or dependency).
 */
export function refusesTemplateExpiry(facts) {
  if ( !facts?.marksExpired || !facts.onItem || !facts.byActivity ) return false;
  if ( facts.transfer || facts.appliedEnchantment || facts.profileOn ) return false;
  // An enchantment-type effect on its own item is a profile of a self-enchantment: switched on in place, it really ends.
  return facts.type !== "enchantment";
}
