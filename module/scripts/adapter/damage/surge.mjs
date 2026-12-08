/**
 * Arcana lot 9 (Boon of Erupting Spellpower, Spell Overload): the spell form of `greatWeaponFighting` (core/damage/surge.mjs), asked before
 * the damage roll of a spell cast with a spell slot, on the caster's client (the damage roll is theirs). "No" first: without an answer
 * nothing is spent. Accepted: one use of the rule's activity is spent, and the roll carries `surge` (runtime/characters/fighter.mjs turns its dice
 * to "min3"; runtime/engine/engine-commands.mjs gives the condition to each creature it damages).
 */

import { MODULE_ID } from "../../constants.mjs";
import { surgeOffered, spellSurge } from "../../core/damage/surge.mjs";
import { contentOf } from "../content/content.mjs";
import { askChoice } from "../engine/choices.mjs";
import { usesHolderOf } from "../turn/uses.mjs";
import { castOf } from "../spells/after-cast.mjs";

/**
 * The surge chosen for this damage roll, or null.
 * @param {ChatMessage|null} usage   The spell's usage card.
 * @returns {Promise<{item: string, name: string, status: string|null}|null>}
 */
export async function askSpellSurge(usage) {
  const cast = castOf(usage);
  const actor = cast?.actor;
  if ( !actor ) return null;
  for ( const item of actor.items ?? [] ) {
    const rule = contentOf(item).entry?.greatWeaponFighting;
    if ( !spellSurge(rule) ) continue;
    const activity = rule.uses ? item.system?.activities?.get?.(rule.uses) : null;
    const holder = activity ? usesHolderOf(activity) : null;
    if ( !surgeOffered(rule, cast, holder) ) continue;
    const answer = await askChoice(actor, {
      actor: actor.uuid, item: item.name,
      prompt: game.i18n.format("DND5ECOMBAT.Surge.Question", { item: item.name, spell: cast.spell.name }),
      options: [{ id: "no", label: game.i18n.localize("DND5ECOMBAT.Surge.No") }, { id: "yes", label: game.i18n.localize("DND5ECOMBAT.Surge.Yes") }]
    });
    if ( answer?.id !== "yes" ) continue;
    if ( holder ) await holder.spend().catch(err => console.warn(`${MODULE_ID} | ${item.name}: use not spent`, err));
    console.log(`${MODULE_ID} | ${item.name}: ${cast.spell.name}'s damage dice count 1 and 2 as 3`);
    return { item: item.uuid, name: item.name, status: rule.status ?? null };
  }
  return null;
}
