/**
 * Dispel Magic, "one creature, object, or magical effect" (SPL-148): a click aims at a creature, never at an area. When a spell area is in
 * range, this window asks first, on the client of whoever casts and before anything is spent: a creature (the usual aim) or one of the
 * areas, which leaves with the use. Closed: nothing is cast. With no area in range there is no window.
 */

import { MODULE_ID } from "../constants.mjs";
import { reachesAreas } from "../core/spells/dispel.mjs";
import { contentOf } from "../adapter/content/content.mjs";
import { handleChoiceQuery } from "../adapter/engine/choices.mjs";
import { dispellableZones } from "../adapter/spells/dispel.mjs";
import { castOnZone } from "../runtime/spells/dispel.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";
import { loc } from "../runtime/shared.mjs";

/**
 * Asks, when there is something to ask.
 * @param {TokenDocument} token                 Who casts.
 * @param {Activity} activity
 * @param {[object, object, object]} usage      The suspended use: its usage, dialog and message configurations.
 * @param {object} then
 * @param {() => any} then.aim                  Opens the usual aim at a creature.
 * @param {(fn: Function) => Promise} then.launch  Runs the use (one intention at a time).
 * @returns {boolean}  True when the window opened; false: no area to offer, the caller aims.
 */
export function offerDispelArea(token, activity, usage, { aim, launch }) {
  if ( !contentOf(activity.item).entry?.dispel || !reachesAreas(activity.target?.affects?.type) ) return false;
  // An area the GM hid is not named to a player.
  const zones = dispellableZones(activity, token).filter(z => game.user.isGM || !z.region.hidden);
  if ( !zones.length ) return false;
  const label = z => loc("Dissipation.ZoneNom", { spell: z.name, level: z.level, caster: shownName(z.actor) });
  handleChoiceQuery({ actor: activity.actor.uuid, item: activity.item.name, prompt: loc("Dissipation.Quoi"), untimed: true, options: [
    { id: "creature", label: loc("Dissipation.UneCreature"), icon: "fa-solid fa-user" },
    ...zones.map(z => ({ id: z.key, label: label(z), icon: "fa-solid fa-hurricane" }))
  ] }).then(answer => {
    if ( !answer ) return ui.notifications.info(loc("Visee.Annulee"));
    return (answer.id === "creature") ? aim() : launch(() => castOnZone(activity, usage, answer.id));
  }).catch(err => console.error(`${MODULE_ID} | area to dispel`, err));
  return true;
}
