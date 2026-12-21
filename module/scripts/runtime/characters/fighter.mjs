/**
 * The Fighter (SPEC §21): what goes neither through the turn budget (Action Surge, Tactical Shift: runtime/turn/turn.mjs) nor
 * through the marks (Studied Attacks: runtime/attack/mastery.mjs).
 *
 *  - Heroic Warrior: at the start of its turn, in combat, the Champion receives Heroic Inspiration if it does not have it
 *    (`system.attributes.inspiration` of dnd5e). Active GM.
 *  - Great Weapon Fighting: on the author's client, at the damage roll of a melee attack with a two-handed
 *    weapon (Two-Handed property, or Versatile wielded with two hands): each die of the weapon's part becomes "min3" (a 1 or
 *    a 2 counts as 3).
 *  - Thrown Weapon Fighting: +2 to the weapon's part of a thrown attack that hits.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { enchantmentDamagePart, minThree, weaponOwnRolls, weaponStyle } from "../../core/damage/surge.mjs";
import { weaponEnchantmentParts } from "../../adapter/damage/surge.mjs";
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
    // Spellfire Adept names a damage type: the dice join a roll of that type.
    const first = (hitDice.damageType && config.rolls.find(r => (r.options?.type === hitDice.damageType) || Array.from(r.options?.types ?? []).includes(hitDice.damageType))) || config.rolls[0];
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
    // §654: every part written on the weapon's attack activity (its base die and its own extra dice), only its own formula
    // (`parts[0]`): bonuses appended to it and the rolls other features push stay as they are.
    const parts = Array.from(activity.damage?.parts ?? []).map(p => ({ base: !!p.base, enchantment: !!p.enchantment,
      formula: p.formula ?? "", types: Array.from(p.types ?? []) }));
    // An extra part counts when written in the stored activity; one an enchantment adds only when the weapon enchanted itself
    // (adapter/damage/surge.mjs `weaponEnchantmentParts`).
    const stored = Object.values(weapon._source?.system?.activities?.[activity.id]?.damage?.parts ?? {}).map(enchantmentDamagePart).filter(Boolean);
    const own = config.ammunition ? null : weaponOwnRolls(parts, config.rolls, { stored, enchantments: weaponEnchantmentParts(weapon) });
    const rolls = own ? own.rolls.map(i => config.rolls[i]) : [base];
    for ( const roll of rolls ) roll.parts = (roll.parts ?? []).map((p, i) => (i === 0 ? minThree(p) : p));
    log(`Great Weapon Fighting: ${rolls.map(r => r.parts?.[0]).join(", ")}${own ? "" : " (base roll only: parts and rolls not lined up)"}`
      + (own?.unknown ? ` (${own.unknown} added part(s) of unknown origin left as rolled)` : ""));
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
