/**
 * Le Guerrier (SPEC §21) : ce qui ne passe ni par le budget du tour (Fougue, Décalage tactique : runtime/turn/turn.mjs) ni par les
 * marques (Attaques avisées : runtime/attack/mastery.mjs).
 *
 *  - Héros du champ d'honneur : au début de son tour, en combat, le Champion reçoit l'Inspiration héroïque s'il ne l'a pas
 *    (`system.attributes.inspiration` de dnd5e). MJ actif.
 *  - Style Armes à deux mains : sur le client de l'auteur, au jet de dégâts d'une attaque de corps à corps avec une arme à deux
 *    mains (propriété Deux mains, ou Polyvalente maniée à deux mains) : chaque dé de la part de l'arme devient « min3 » (un 1 ou
 *    un 2 compte 3).
 *  - Style Armes de jet : +2 à la part de l'arme d'une attaque lancée qui touche.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { minThree, weaponStyle } from "../../core/damage/surge.mjs";
import { route } from "../router.mjs";
import { enqueue } from "../queue.mjs";
import { log } from "../shared.mjs";

const hasRule = (actor, key) => Array.from(actor?.items ?? []).some(i => contentOf(i).entry?.[key]);
const ruleValue = (actor, key) => Array.from(actor?.items ?? []).map(i => contentOf(i).entry?.[key]).find(v => v !== undefined) ?? null;

function onTurnStart(combat, prior, current) {
  const actor = combat.combatants.get(current?.combatantId)?.actor;
  if ( !actor || !hasRule(actor, "heroicWarrior") || actor.system.attributes?.inspiration ) return;
  if ( (actor.system.attributes?.hp?.value ?? 0) <= 0 ) return;
  return enqueue(`heroic:${actor.uuid}`, async () => {
    await actor.update({ "system.attributes.inspiration": true });
    log(`${actor.name}: Heroic Inspiration (Heroic Warrior)`);
  });
}

function onPreRollDamage(config, dialog, message) {
  const activity = config.subject;
  const actor = activity?.actor;
  const weapon = activity?.item;
  // Arcana lot 9 (Erupting Spellpower): the surge chosen before this spell damage roll (adapter/damage/surge.mjs) — every die "min3", and the
  // card remembers it for the condition given to the creatures it damages (runtime/engine/engine-commands.mjs).
  const surge = config?.[MODULE_ID]?.surge;
  if ( surge && config.rolls?.length ) {
    for ( const roll of config.rolls ) roll.parts = (roll.parts ?? []).map(minThree);
    if ( message ) foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.surge`, surge);
    log(`${surge.name}: ${config.rolls.map(r => (r.parts ?? []).join(" + ")).join(", ")}`);
  }
  // Arcana lot 9 (Evocation Adept): the Hit Point Dice spent before this spell damage roll (adapter/damage/hit-dice-damage.mjs), added to the
  // first roll, at its damage type.
  const hitDice = config?.[MODULE_ID]?.hitDice;
  if ( hitDice?.formula && config.rolls?.length ) {
    const first = config.rolls[0];
    first.parts = [...(first.parts ?? []), hitDice.formula];
    log(`${hitDice.name}: +${hitDice.formula}`);
  }
  if ( !actor || (activity.type !== "attack") || (weapon?.type !== "weapon") || !config.rolls?.length ) return true;
  const mode = config.attackMode ?? "";
  const base = config.rolls.find(r => r.base) ?? config.rolls[0];
  const props = weapon.system.properties;
  const melee = (activity.attack?.type?.value === "melee") && !mode.startsWith("thrown");
  // Arcana lot 9: only the style itself (`true`) — the spell form of the key (Erupting Spellpower) is asked before a spell's damage.
  if ( melee && Array.from(actor.items ?? []).some(i => weaponStyle(contentOf(i).entry?.greatWeaponFighting)) && (props?.has("two") || (props?.has("ver") && (mode === "twoHanded"))) ) {
    base.parts = (base.parts ?? []).map((p, i) => (i === 0 ? minThree(p) : p));
    log(`Great Weapon Fighting: ${base.parts[0]}`);
  }
  const thrown = ruleValue(actor, "thrownDamage");
  if ( thrown && mode.startsWith("thrown") && props?.has("thr") ) {
    base.parts = [...(base.parts ?? []), String(thrown)];
    log(`Thrown Weapon Fighting: +${thrown}`);
  }
  return true;
}

export function registerFighter() {
  route("combatTurnChange", onTurnStart, { executor: true, label: "Heroic Warrior: inspiration not given" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "Fighter fighting styles" });
}
