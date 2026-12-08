/**
 * §560: a spell weapon's attack (Flame Blade, Produce Flame: a trace that offers an attack, §554) shows the spell's icon in the
 * character sheet's favorites, not the generic one of its attack activity. dnd5e draws an activity favorite with `activity.img`
 * (BaseActivityData#getFavoriteData, dnd5e.mjs:19945; templates/actors/character-sidebar.hbs:249, `data-favorite-id`): on each sheet
 * render, the favorite's image takes the spell's. Nothing is written on the item.
 */
import { route } from "../runtime/router.mjs";
import { spellWeapons } from "../adapter/effects/traces.mjs";

function favoriteIcons(actor, element) {
  if ( !element?.querySelectorAll || (actor?.documentName !== "Actor") ) return;
  for ( const weapon of spellWeapons(actor) ) {
    const img = element.querySelector(`[data-favorite-id="${CSS.escape(weapon.favorite)}"] figure img`);
    if ( img && weapon.img ) img.src = weapon.img;
  }
}

export function registerSpellWeaponsUI() {
  route("renderBaseActorSheet", (app, element) => favoriteIcons(app.document, element), { label: "spell weapon: favorite icon" });
}
