/**
 * Heroes of Faerun F3: the weapon of a reaction attack the player picks (`use { weapon: true, choose: true }`: Zhentarim Tactics, « you can
 * make an Opportunity Attack »). Without the choice the first melee attack is used (Sentinel's own reaction).
 */

import { askChoice } from "./choices.mjs";

/**
 * @param {Actor5e} actor  The attacker (the creature that reacts).
 * @param {Array<{activity: string, name: string, img?: string}>} attacks  Its melee attacks (adapter/engine/reactions.mjs, `meleeAttacksOf`).
 * @param {string} item  What asks (the window's title).
 * @returns {Promise<string|null>}  The uuid of the attack's activity; the first one when the player does not answer; null without any.
 */
export async function chosenMeleeAttack(actor, attacks, item) {
  if ( attacks.length < 2 ) return attacks[0]?.activity ?? null;
  const answer = await askChoice(actor, { actor: actor.uuid, item, prompt: game.i18n.localize("DND5ECOMBAT.ChoixArme"),
    options: attacks.map((a, i) => ({ id: `w${i}`, label: a.name, icon: "fa-solid fa-hand-fist" })) });
  return attacks[Number(String(answer?.id ?? "w0").slice(1))]?.activity ?? attacks[0].activity;
}
