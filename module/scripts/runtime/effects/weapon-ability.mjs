/**
 * Bladesong, Bladework (content key `weaponAbilityIfHigher`): the enchantment the premium module puts on each proficient weapon while the song
 * runs forces Intelligence on the weapon's attacks (and so its damage), even when Intelligence is lower than Strength or Dexterity. Before the
 * enchantment is written (on the client that creates it, no write more), the change is rewritten so that Intelligence is offered next to the
 * weapon's own abilities: dnd5e uses the highest modifier of those (core/characters/weapon-ability.mjs). The enchantment lives only while the
 * song does: no stored data is changed, a song already running when the module is updated keeps its old enchantment until it ends.
 *
 * Shillelagh ("spellcasting": the spell's own ability) goes the same way; its enchantment comes straight from the spell's activity, not from an
 * effect of the feature.
 */

import { offerAbilityChanges } from "../../core/characters/weapon-ability.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { offeredAbilityOf } from "../../adapter/attack/offered-ability.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** The ability the feature that placed this enchantment may use when it is the higher, or null (the enchantment is another's). */
function abilityOf(enchantment) {
  const uuid = enchantment.origin ?? enchantment.system?.origin?.activity;
  const source = uuid ? fromUuidSync(uuid, { strict: false }) : null;
  const item = (source?.documentName === "ActiveEffect") ? originItemOf(source) : (source?.item ?? null);
  const ability = item ? (contentOf(item).entry?.weaponAbilityIfHigher ?? null) : null;
  return (ability === "spellcasting") ? (source.spellcastingAbility ?? null) : ability;
}

function onPreCreate(effect) {
  if ( (effect.type !== "enchantment") || (effect.parent?.documentName !== "Item") ) return;
  const ability = abilityOf(effect);
  const changes = ability ? offerAbilityChanges(effect._source.system?.changes, ability) : null;
  if ( !changes ) return;
  effect.updateSource({ "system.changes": changes });
  log(`${effect.parent.name}: ${effect.name}, ${ability} offered with the weapon's own abilities (the highest modifier is used)`);
}

/** The roll starts from the offered ability, not from the one of the weapon's last roll (dnd5e's window, when it opens, keeps the last word). */
function onPreRollAttack(config) {
  const ability = offeredAbilityOf(config?.subject, config?.ability);
  if ( ability === config?.ability ) return true;
  config.ability = ability;
  log(`${config.subject.item.name}: attacks with ${ability}, offered by its enchantment`);
  return true;
}

export function registerWeaponAbility() {
  route("dnd5e.preRollAttackV2", onPreRollAttack, { cancellable: true, label: "weapon ability: the offered ability not used" });
  route("preCreateActiveEffect", onPreCreate, { label: "weapon ability: enchantment not rewritten" });
}
