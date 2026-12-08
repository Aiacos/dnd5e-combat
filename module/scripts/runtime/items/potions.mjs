/**
 * §53 : les potions — le sort qu'une potion fait lancer ne demande pas de concentration (« no Concentration required », Guide
 * du maître : Clairvoyance, Rapetissement, Forme gazeuse, Croissance, Lecture des pensées, Rapidité ; les données du Rapetissement,
 * de la Clairvoyance… ne retirent pas toutes la propriété). Le reste : adapter/engine/usage.mjs (pour le buveur), adapter/items/scrolls.mjs
 * (pas un sort lancé), ui/pointer.mjs (rien à viser).
 */

import { potionOfCast, notePotionCast, stampCachedSpell, completeEffectChanges, completeEffectStatuses, foldEffectRiders } from "../../adapter/items/potions.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** `dnd5e.preUseActivity` (après la préparation de l'utilisation, mixin.mjs:500) : pas de concentration à commencer. */
function onPreUse(activity, usageConfig) {
  const potion = potionOfCast(activity?.item);
  if ( !potion || !usageConfig?.concentration?.begin ) return;
  usageConfig.concentration.begin = false;
  log(`${activity.item.name} (${potion.name}): no concentration`);
}

export function registerPotions() {
  // L'activité « cast » ne passe pas par `dnd5e.preUseActivity` mais par `dnd5e.preUseLinkedSpell` (activity/cast.mjs:71-90) :
  // la potion existe encore, la copie du sort n'est pas créée.
  route("dnd5e.preUseLinkedSpell", activity => { notePotionCast(activity); }, { label: "potion: casting not noted" });
  route("dnd5e.preUseActivity", onPreUse, { label: "potion: concentration not removed" });
  route("preCreateActiveEffect", effect => {
    const n = completeEffectChanges(effect);
    if ( n ) log(`${effect.parent?.name ?? "?"}: ${effect.name} completed (${n} change(s))`);
    const s = completeEffectStatuses(effect);   // §96
    if ( s ) log(`${effect.parent?.name ?? "?"}: ${effect.name} completed (${s} status(es))`);
    const folded = foldEffectRiders(effect);   // §526 (#255)
    if ( folded.length ) log(`${effect.parent?.name ?? "?"}: ${effect.name} carries ${folded.join(", ")} itself (rider ends with it)`);
  }, { label: "potion: effect not completed" });
  route("preCreateItem", (item, data) => { if ( stampCachedSpell(item, data) ) log(`${item.name}: cast from a potion`); },
    { label: "potion: cast spell not marked" });
}
