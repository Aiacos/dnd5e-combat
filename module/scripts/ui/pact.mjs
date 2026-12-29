/**
 * §16.45: the Pact of the Blade window — a weapon of the inventory or "Summon a weapon…" (dnd5e's compendium, Simple
 * or Martial Melee). The damage type is chosen at each attack (§16.45). The interface asks;
 * runtime/spells/enchant.mjs (`pactWith`) casts.
 */

import { ownPactWeapons, pickConjuredWeapon } from "../adapter/spells/enchant.mjs";
import { loc, esc, logQuiet } from "../runtime/shared.mjs";
import { weaponCard, pickCard } from "./cards.mjs";

const CONJURE = "conjure";

/** Returns `{ itemUuid | conjureUuid }`, or null if one gives up. */
export async function askPact(activity) {
  const weapons = ownPactWeapons(activity);
  const cards = [...weapons.map(weaponCard), `
    <div class="dnd5e-combat-form" data-uuid="${CONJURE}" title="${esc(loc("Pacte.Invoquer"))}">
      <i class="fa-solid fa-wand-sparkles" style="font-size: 48px; margin: 12px 0;"></i><span class="name">${esc(loc("Pacte.Invoquer"))}</span>
    </div>`].join("");
  const content = `<p class="hint">${esc(loc("Pacte.TypeAChaqueAttaque"))}</p><div class="dnd5e-combat-forms">${cards}</div>`;
  const pick = await pickCard({ title: activity.item.name, icon: "fa-solid fa-khanda", width: 520, content,
    label: loc("Pacte.Lier"), buttonIcon: "fa-solid fa-link" });
  if ( !pick ) return null;
  if ( pick !== CONJURE ) return { itemUuid: pick };
  const conjureUuid = await pickConjuredWeapon().catch(logQuiet);
  return conjureUuid ? { conjureUuid } : null;
}
