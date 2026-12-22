/**
 * Polearm Master, Pole Strike: the Bonus Action attack made with the opposite end of the held polearm. Its activity sits on the feat, so dnd5e
 * knows nothing of the weapon: these functions find it. The project owner's decisions (2026-12-22): the strike takes the weapon's ability, magic
 * bonus and mastery property; its die stays the feat's; a damage type a spell or a pact added to the weapon is offered beside the feat's own.
 * The feat is known by its content key (`reactiveStrike`, its other half). Read only.
 */

import { MODULE_ID } from "../../constants.mjs";
import { polearmFits, poleStrikeTypes } from "../../core/characters/feats.mjs";
import { contentOf } from "../content/content.mjs";

/** One melee attack per held weapon the feat works with; none when `activity` is not Pole Strike. */
export function poleStrikeAttacksOf(activity) {
  if ( (activity?.type !== "attack") || (activity.item?.type !== "feat") || (contentOf(activity.item).entry?.reactiveStrike !== true) ) return [];
  return (activity.actor?.items ?? [])
    .filter(i => (i.type === "weapon") && i.system.equipped && polearmFits({ baseItem: i.system.type?.baseItem, properties: i.system.properties }))
    .map(i => Array.from(i.system.activities ?? []).find(a => (a.type === "attack") && (a.attack?.type?.value === "melee")
      && (a.attack.type.classification === "weapon")))
    .filter(Boolean);
}

/** The attack whose weapon this Pole Strike is made with: the one chosen at the use (flag of the usage card), else the first; or null. */
export function poleStrikeAttackOf(activity, usage=null) {
  const attacks = poleStrikeAttacksOf(activity);
  const chosen = usage?.getFlag?.(MODULE_ID, "poleStrike");
  return attacks.find(a => a.item.id === chosen) ?? attacks[0] ?? null;
}

/** The magic bonus of a weapon for its bearer (0 without attunement when it needs some). */
export function magicBonusOf(attack) {
  const system = attack?.item?.system;
  return system?.magicAvailable ? (Number(dnd5e.utils.simplifyBonus(system.magicalBonus, attack.getRollData())) || 0) : 0;
}

/** The damage types this Pole Strike may deal, its own first; empty when there is nothing to choose. */
export function poleStrikeTypesOf(activity, usage=null) {
  const base = poleStrikeAttackOf(activity, usage)?.item.system.damage?.base;
  return base ? poleStrikeTypes(activity.damage?.parts?.[0]?.types, base.types, base._source?.types) : [];
}
