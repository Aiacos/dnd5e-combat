/**
 * Heroes of Faerun F3: the weapon of a reaction attack the player picks (`use { weapon: true, choose: true }`: Zhentarim Tactics, « you can
 * make an Opportunity Attack »; Riposte, #466). Without the choice the first melee attack is used (Sentinel's own reaction).
 */

import { unarmedLast } from "../../core/engine/reaction.mjs";
import { identifierOf } from "../content/content.mjs";
import { askChoice } from "./choices.mjs";

const isUnarmed = attack => identifierOf(fromUuidSync(attack.activity, { strict: false })?.item).id === "unarmed-strike";

/**
 * @param {Actor5e} actor  The attacker (the creature that reacts).
 * @param {Array<{activity: string, name: string, img?: string}>} attacks  Its melee attacks (adapter/engine/reactions.mjs, `meleeAttacksOf`).
 * @param {string} item  What asks (the window's title).
 * @param {object} [options]
 * @param {boolean} [options.auto]  The scenario tool `autoReact: "first"`: the first option, without a window, as for the reaction itself.
 * @returns {Promise<string|null>}  The uuid of the attack's activity; the first one when the player does not answer (a
 *   weapon before the Unarmed Strike, always last: #466); null without any.
 */
export async function chosenMeleeAttack(actor, attacks, item, { auto=false }={}) {
  if ( attacks.length < 2 ) return attacks[0]?.activity ?? null;
  const ordered = unarmedLast(attacks, isUnarmed);
  if ( auto ) return ordered[0].activity;
  // `preselect`: past six attacks the window is an alphabetical list, which opens on the first weapon.
  const answer = await askChoice(actor, { actor: actor.uuid, item, prompt: game.i18n.localize("DND5ECOMBAT.ChoixArme"),
    options: ordered.map((a, i) => ({ id: `w${i}`, label: a.name, icon: "fa-solid fa-hand-fist", preselect: i === 0 })) });
  return ordered[Number(String(answer?.id ?? "w0").slice(1))]?.activity ?? ordered[0].activity;
}
