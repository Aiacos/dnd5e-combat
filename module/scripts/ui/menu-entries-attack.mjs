/**
 * The attack entries of the context menu on another token, taken out of ui/menu-entries-token.mjs: they are shown on a creature, and on
 * an object marked attackable (MNU-162), which gets these alone.
 */

import { canBeThrown } from "../adapter/turn/turn.mjs";
import { unarmedAttackOf } from "../adapter/turn/basics.mjs";
import { pilotOf, commandActivities, commandLabel } from "../adapter/summons/pilot.mjs";
import { grappleEffectsOf, grapplerOf } from "../adapter/attack/grapple.mjs";
import { traceAttacks } from "../adapter/effects/traces.mjs";
import { tetheredToken, tetherItems, tetherRuleOf } from "../adapter/spells/tether.mjs";
import { weaponAttacks } from "../runtime/engine/actions.mjs";
import { attackForTurn } from "../runtime/turn/second-attack.mjs";
import { loc } from "../runtime/shared.mjs";
import { MENU_GROUPS, tagEntries } from "../core/table/menu-groups.mjs";
import { engageWith } from "./pointer.mjs";

/** §16.15: the commands of a piloted object in hand (Spiritual Weapon's attack, the Hand's effects); `pilot`: what pilots it, or null. */
export function commandEntries(token, target, pilot, { aggressive=true }={}) {
  const entries = [];
  // Des dégâts sans jet (« Écraser » de la Main agrippante) ne valent que contre la créature que l'objet agrippe.
  const heldByPilot = pilot && grappleEffectsOf(target.actor).some(e => grapplerOf(e)?.uuid === token.actor?.uuid);
  for ( const activity of pilot ? commandActivities(pilot) : [] ) {
    if ( (activity.type === "damage") && !heldByPilot ) continue;
    if ( !aggressive && ["attack", "damage", "save"].includes(activity.type) ) continue;
    const attack = activity.type === "attack";
    entries.push({ icon: attack ? "fa-solid fa-sword" : "fa-solid fa-wand-sparkles",
      label: loc(attack ? "Menu.Attaquer" : "Menu.Utiliser", { name: commandLabel(activity) }),
      run: event => engageWith(token, target, activity, { event }), preview: { token, target, activity } });
  }
  return entries;
}

/** The weapons of the token in hand, a linked spell's next strike, the spell weapon it holds. */
export function strikeEntries(token, target) {
  const entries = [];
  for ( const { activity: main, melee } of weaponAttacks(token.actor) ) {
    // #464: once the Attack action is used up with this weapon, its Bonus Action attack, which the entry then names.
    const activity = attackForTurn(main);
    const name = (activity === main) ? main.item.name : commandLabel(activity);
    entries.push({ icon: melee ? "fa-solid fa-sword" : "fa-solid fa-bow-arrow",
      label: loc("Menu.Attaquer", { name }), run: event => engageWith(token, target, activity, { event }),
      preview: { token, target, activity } });
    // §15.2 : une arme Légère offre le mode « main secondaire » de dnd5e (action Bonus, ou Coup double).
    if ( main.item.system.attackModes?.some(m => m.value === "offhand") ) {
      entries.push({ icon: "fa-solid fa-hand-back-fist",
        label: loc("Menu.MainSecondaire", { name: main.item.name }), run: event => engageWith(token, target, main, { mode: "offhand", event }),
        preview: { token, target, activity: main, mode: "offhand" } });
    }
    if ( canBeThrown(activity) ) {
      entries.push({ icon: "fa-solid fa-hand-point-right",
        label: loc("Menu.Lancer", { name }), run: event => engageWith(token, target, activity, { mode: "thrown", event }),
        preview: { token, target, activity, mode: "thrown" } });
      // §240 (issue #13) : une arme Légère et de Lancer offre aussi le lancer de la main secondaire (`thrown-offhand` de dnd5e,
      // weapon.mjs:204) — même coût que la main secondaire (action Bonus, ou Coup double).
      if ( main.item.system.attackModes?.some(m => m.value === "thrown-offhand") ) {
        entries.push({ icon: "fa-solid fa-hand-point-right",
          label: loc("Menu.LancerMainSecondaire", { name: main.item.name }),
          run: event => engageWith(token, target, main, { mode: "thrown-offhand", event }),
          preview: { token, target, activity: main, mode: "thrown-offhand" } });
      }
    }
  }
  // §16.43 : l'action suivante d'un lien (Trait ensorcelé : 1d12, action Bonus), sur la créature liée.
  for ( const item of tetherItems(token.actor) ) {
    const activity = item.system.activities?.get(tetherRuleOf(item)?.activity ?? "");
    if ( activity && (tetheredToken(item) === target) ) {
      entries.push({ icon: "fa-solid fa-bolt", label: loc("Menu.Utiliser", { name: item.name }), run: event => engageWith(token, target, activity, { event }),
        preview: { token, target, activity } });
    }
  }
  // §16.41 : une arme de sort invoquée (Lame de feu), tant que sa trace est là.
  for ( const activity of traceAttacks(token.actor) ) {
    entries.push({ icon: "fa-solid fa-fire", label: loc("Menu.Attaquer", { name: activity.item.name }), run: event => engageWith(token, target, activity, { event }),
      preview: { token, target, activity } });
  }
  return entries;
}

/** The Unarmed Strike; `offensive`: MNU-20 (#460), the choice opens its own menu, so its offensive entries say so themselves. */
export const unarmedEntry = (token, target, unarmed) => ({ icon: "fa-solid fa-hand-fist", label: loc("Menu.MainsNues"),
  run: event => engageWith(token, target, unarmed, { event }), preview: { token, target, activity: unarmed }, offensive: true });

/**
 * MNU-162: what strikes an attackable object — not Grapple, Shove nor Help, which are about a creature. A piloted object in hand has
 * the commands that attack or call for a save.
 */
export function attackEntries(token, target) {
  const pilot = pilotOf(token);
  if ( pilot ) {
    const entries = commandEntries(token, target, pilot).filter(e => ["attack", "save"].includes(e.preview.activity.type));
    return tagEntries(entries, MENU_GROUPS.ATTACK);
  }
  const unarmed = unarmedAttackOf(token.actor);
  return tagEntries([...strikeEntries(token, target), ...(unarmed ? [unarmedEntry(token, target, unarmed)] : [])], MENU_GROUPS.ATTACK);
}
