/**
 * Polearm Master, Pole Strike (adapter/attack/pole-strike.mjs): the attack made with the opposite end of the held polearm follows that weapon.
 *  - At the use (author's client, before the legality check): with two such weapons in hand, which one is asked; the answer goes on the usage card.
 *  - Attack roll: the ability the weapon attacks with (Shillelagh, a pact weapon, a Monk's Dexterity), its magic bonus, its mastery property.
 *  - Damage roll: the same modifier (dnd5e takes it from the attack message) the magic bonus and the chosen damage type, on the feat's own die.
 * Without a fitting weapon in hand, nothing changes: dnd5e's Strength.
 * Limit: what else a weapon carries (extra damage dice, a flat attack bonus) stays with the weapon's own attack.
 */

import { MODULE_ID } from "../../constants.mjs";
import { poleStrikeAttacksOf, poleStrikeAttackOf, poleStrikeTypesOf, magicBonusOf } from "../../adapter/attack/pole-strike.mjs";
import { standingMasteryOf, masteryChoicesOf, ownMasteryOf } from "../../adapter/attack/mastery.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { cleaveModifier } from "../../core/attack/mastery.mjs";
import { route } from "../router.mjs";
import { relaunchUse } from "../engine/relaunch.mjs";
import { dexterityFor } from "./monk.mjs";
import { log, locEsc } from "../shared.mjs";

/** The weapon of the last Pole Strike on this client, by activity (Cleave's second attack is made with the same one, without asking). */
const lastWeapon = new Map();

/** Which weapon? Closed, or left unanswered until the window's delay: the first. */
async function ask(activity, attacks) {
  const picked = await timedWait({
    window: { title: `${activity.item.name} — ${activity.actor?.name ?? ""}`, icon: "fa-solid fa-staff" },
    content: `<p>${locEsc("PoleStrike.Question", { item: activity.item.name })}</p>`,
    buttons: attacks.map((a, i) => ({ action: `weapon${i}`, label: a.item.name, default: i === 0 }))
  }, { fallback: "weapon0", awaiting: { actor: activity.actor, kind: "choice" } });
  return (attacks[Number(String(picked ?? "").replace("weapon", ""))] ?? attacks[0]).item.id;
}

function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  const attacks = poleStrikeAttacksOf(activity);
  if ( !attacks.length ) return true;
  const ours = (usageConfig[MODULE_ID] ??= {});
  if ( ours.cleave ) ours.poleStrike ??= lastWeapon.get(activity.uuid);
  if ( !attacks.some(a => a.item.id === ours.poleStrike) ) {
    if ( attacks.length > 1 ) {
      // The targets of the suspended use leave again with the relaunch.
      const targets = Array.from(game.user.targets);
      ask(activity, attacks).then(id => {
        if ( !game.user.targets.size ) for ( const t of targets ) t.setTarget(true, { releaseOthers: false });
        return relaunchUse(activity, { ...usageConfig, [MODULE_ID]: { ...ours, poleStrike: id } }, dialogConfig, messageConfig);
      }).catch(err => console.error(`${MODULE_ID} | Pole Strike`, err));
      return false;
    }
    ours.poleStrike = attacks[0].item.id;
  }
  lastWeapon.set(activity.uuid, ours.poleStrike);
  if ( messageConfig ) foundry.utils.setProperty(messageConfig, `data.flags.${MODULE_ID}.poleStrike`, ours.poleStrike);
  return true;
}

/** The usage card a roll comes from, by the message it is about to post. */
const usageOf = message => game.messages.get(foundry.utils.getProperty(message ?? {}, "data.system.origin") ?? "") ?? null;

/** The attack of the weapon chosen at the use; a roll that names no card (the card's own Attack button) takes the last one chosen here. */
function attackOf(activity, usage) {
  const last = usage ? null : lastWeapon.get(activity?.uuid);
  return (last && poleStrikeAttacksOf(activity).find(a => a.item.id === last)) || poleStrikeAttackOf(activity, usage);
}

/** The ability the weapon itself would attack with (a Monk's Dexterity when it is the higher). */
function abilityOf(attack) {
  const monk = dexterityFor({ subject: attack });
  return (monk && (monk.dex > (attack.actor.system.abilities?.[attack.ability]?.mod ?? -Infinity))) ? "dex" : attack.ability;
}

/** The weapon's magic bonus, as a part of its own in the roll. */
function addMagic(roll, attack) {
  const bonus = magicBonusOf(attack);
  if ( !bonus || !roll ) return;
  roll.parts = [...(roll.parts ?? []), "@poleMagic"];
  roll.data = { ...(roll.data ?? {}), poleMagic: bonus };
}

function onPreRollAttack(config, dialog, message) {
  const attack = attackOf(config?.subject, usageOf(message));
  if ( !attack ) return true;
  const ability = abilityOf(attack);
  if ( ability ) config.ability = ability;
  config.mastery = standingMasteryOf(attack.item) ?? masteryChoicesOf(attack.item)[0] ?? ownMasteryOf(attack.item) ?? undefined;
  addMagic(config.rolls?.[0], attack);
  log(`Pole Strike with ${attack.item.name}: ${ability ?? "dnd5e's ability"}, mastery ${config.mastery ?? "none"}`);
  return true;
}

function onPreRollDamage(config, dialog, message) {
  const usage = usageOf(message);
  const attack = attackOf(config?.subject, usage);
  const roll = config?.rolls?.[0];
  if ( !attack || !roll ) return true;
  // Rolled without an attack (the sheet's own button): the ability was not passed.
  if ( !config.ability ) roll.data = { ...roll.data, mod: attack.actor.system.abilities?.[abilityOf(attack)]?.mod ?? roll.data?.mod };
  if ( usage?.getFlag(MODULE_ID, "cleave") ) roll.data = { ...roll.data, mod: cleaveModifier(roll.data?.mod ?? 0) };
  // The chosen type is the weapon's, not one of the feat's own (those are applied by runtime/areas/areas.mjs).
  const type = config[MODULE_ID]?.damageType;
  if ( poleStrikeTypesOf(config.subject, usage).includes(type) ) roll.options = { ...roll.options, type, types: [...new Set([...(roll.options?.types ?? []), type])] };
  addMagic(roll, attack);
  return true;
}

export function registerPoleStrike() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "Pole Strike: weapon not chosen" });
  route("dnd5e.preRollAttackV2", onPreRollAttack, { cancellable: true, label: "Pole Strike: the weapon's ability, bonus and mastery not used" });
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "Pole Strike: the weapon's bonus not added to the damage" });
}
