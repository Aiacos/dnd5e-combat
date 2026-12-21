/**
 * Bladesong, Bladework (content key `weaponAbilityIfHigher`): the enchantment the premium module puts on each proficient weapon while the song
 * runs forces Intelligence on the weapon's attacks (and so its damage), even when Intelligence is lower than Strength or Dexterity. Before the
 * enchantment is written (on the client that creates it, no write more), the change is rewritten so that Intelligence is offered next to the
 * weapon's own abilities: dnd5e uses the highest modifier of those (core/characters/weapon-ability.mjs). The enchantment lives only while the
 * song does: no stored data is changed, a song already running when the module is updated keeps its old enchantment until it ends.
 */

import { offerAbilityChanges } from "../../core/characters/weapon-ability.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** The ability the feature that placed this enchantment may use when it is the higher, or null (the enchantment is another's). */
function abilityOf(enchantment) {
  if ( !enchantment.origin ) return null;
  const source = fromUuidSync(enchantment.origin, { strict: false });
  const item = (source?.documentName === "ActiveEffect") ? originItemOf(source) : null;
  return item ? (contentOf(item).entry?.weaponAbilityIfHigher ?? null) : null;
}

function onPreCreate(effect) {
  if ( (effect.type !== "enchantment") || (effect.parent?.documentName !== "Item") ) return;
  const ability = abilityOf(effect);
  const changes = ability ? offerAbilityChanges(effect._source.system?.changes, ability) : null;
  if ( !changes ) return;
  effect.updateSource({ "system.changes": changes });
  log(`${effect.parent.name}: ${effect.name}, ${ability} offered with the weapon's own abilities (the highest modifier is used)`);
}

export function registerWeaponAbility() {
  route("preCreateActiveEffect", onPreCreate, { label: "weapon ability: Intelligence forced even when lower" });
}
