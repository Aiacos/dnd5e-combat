/**
 * Heroes of Faerun F8 C: the epic boons that change a roll or a write the engine does not make itself.
 *  - Boon of Bountiful Health: `dnd5e.preCalculateDamage` raises each Temporary Hit Points description of a healing application (a spell, a
 *    potion, a card) by the item's `tempHpBonus`, before dnd5e compares it with the Temporary Hit Points the creature already has; the
 *    direct writes of the Core (vitality, ammunition, species…) call `tempHpGain` themselves. A GM correction writes the sheet directly and
 *    is never raised. `dnd5e.preRollHitDieV2`: a Hit Die spent to regain Hit Points is rolled at its maximum (`hitDiceMaximum`).
 */

import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { tempHpBonusOf, hitDiceAtMaximum } from "../../adapter/characters/bountiful-health.mjs";
import { maximizeDice } from "../../core/health/bountiful-health.mjs";

function onPreCalculateDamage(actor, damages) {
  const bonus = tempHpBonusOf(actor);
  if ( !bonus ) return true;
  for ( const d of damages ) {
    if ( (d.type !== "temphp") || !(Number(d.value) > 0) ) continue;
    d.value = Number(d.value) + bonus;
    log(`${actor.name}: Temporary Hit Points raised by ${bonus}`);
  }
  return true;
}

function onPreRollHitDie(config) {
  const actor = config?.subject;
  if ( !hitDiceAtMaximum(actor) || !config.rolls?.[0]?.parts?.length ) return true;
  config.rolls[0].parts = config.rolls[0].parts.map(maximizeDice);
  log(`${actor.name}: Hit Die rolled at its maximum`);
  return true;
}

export function registerBoons() {
  route("dnd5e.preCalculateDamage", onPreCalculateDamage, { cancellable: true, label: "Boon of Bountiful Health: Temporary Hit Points raised" });
  route("dnd5e.preRollHitDieV2", onPreRollHitDie, { cancellable: true, label: "Boon of Bountiful Health: Hit Die at its maximum" });
}
