/**
 * Does a spell count as a spell of a class (« Ranger spells », « Sorcerer cantrips »)? Pure rule, no Foundry.
 * The spell's class is what dnd5e resolves (`classIdentifier`), or what `system.sourceItem` writes (`class:ranger`, or a subclass
 * whose class the adapter looked up). A spell whose source is something else (`feat:`, `species:`, `background:`, an item) belongs
 * to no class, even for an actor who has the class: Magic Initiate's cantrip is not a Ranger spell. Only a spell with no source at
 * all (added by hand) counts for a class the actor has.
 */

/**
 * @param {object} spell
 * @param {string} spell.cls            The class asked for (identifier).
 * @param {string} spell.resolved       The class dnd5e resolved or the source wrote ("" when none).
 * @param {string} spell.written        `system.sourceItem` as written ("" when none).
 * @param {boolean} spell.actorHasClass The actor has the class.
 */
export function spellCountsForClass({ cls, resolved, written, actorHasClass }) {
  if ( resolved ) return resolved === cls;
  if ( written ) return false;
  return !!actorHasClass;
}
