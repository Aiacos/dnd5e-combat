/**
 * Réactions (SPEC §7) : une fenêtre s'ouvre à un moment précis d'une résolution, et seulement si
 * quelqu'un peut y répondre. Fonctions pures, aucune dépendance à Foundry.
 *
 * Fenêtres connues :
 *  - "isHit"        l'attaque vient de toucher la créature, avant les dégâts (Bouclier)
 *  - "isDamaged"    la créature vient de subir des dégâts (Représailles infernales)
 *  - "leavesReach"  une créature hostile quitte l'allonge (attaque d'opportunité)
 */

import { hostileSides, neutralFacing } from "../table/factions.mjs";

/** Deux camps sont-ils opposés ? (défini avec les factions, §181 ; réexporté ici pour les appelants d'avant) */
export { areHostile } from "../table/factions.mjs";

/**
 * Les réactions qu'une créature peut proposer dans une fenêtre.
 * @param {Array<{on: string[]}>} declared   Déclarations canoniques de ses items (core/engine/triggers.mjs).
 * @param {string} window
 * @param {{reactionAvailable: boolean, incapacitated?: boolean}} state
 */
export function eligibleReactions(declared, window, { reactionAvailable, incapacitated=false }) {
  if ( incapacitated ) return [];
  // §129 : une déclaration `free` ne coûte pas la Réaction (Chanceux) : proposée même quand celle-ci est prise.
  return declared.filter(r => r.on.includes(window) && (reactionAvailable || (r.free === true)));
}

/**
 * Core#465: does playing this reaction leave the Reaction? A `free` declaration (Lucky, Ring of Feather Falling) or step (§489: a
 * Parry's riposte) does, unless the step names its own cost (Curving Shot: a Bonus Action), which is then the one paid.
 * @param {{free?: boolean}} declared
 * @param {{free?: boolean, cost?: string}} step
 */
export function costsNoReaction(declared, step) {
  return (step?.free === true) || ((declared?.free === true) && !step?.cost);
}

/**
 * #466: the attacks of a reaction in the order the weapon window shows them — the Unarmed Strikes last, the rest as the inventory has it.
 * The first one is the window's answer when nobody picks: a weapon in hand goes before bare hands.
 * @template T
 * @param {T[]} attacks
 * @param {(attack: T) => boolean} isUnarmed
 * @returns {T[]}
 */
export function unarmedLast(attacks, isUnarmed) {
  return [...attacks.filter(a => !isUnarmed(a)), ...attacks.filter(a => isUnarmed(a))];
}

/**
 * §136 : le premier pas d'un chemin qui fait ENTRER dans une allonge (de plus loin à à portée) — l'indice de la position atteinte,
 * ou -1. Une créature qui part déjà à portée n'y entre pas.
 * @param {number[]} distances  La distance à chaque position du chemin, départ compris.
 * @param {number} reach
 */
export function entersAt(distances, reach) {
  for ( let n = 0; n < distances.length - 1; n++ ) {
    if ( (distances[n] > reach + 1e-6) && (distances[n + 1] <= reach + 1e-6) ) return n + 1;
  }
  return -1;
}

/**
 * §136 : Maître d'hast, Attaque réactive — « vous pouvez prendre une Réaction pour porter une attaque de corps à corps contre une
 * créature qui entre dans l'allonge que vous avez avec cette arme ». Ce n'est pas une attaque d'opportunité : Se désengager ne
 * l'évite pas. Une téléportation n'entre pas « dans » l'allonge en s'y déplaçant (limite assumée, comme l'attaque d'opportunité).
 * @param {{disposition: number, teleported: boolean}} mover
 * @param {Array<{token: string, disposition: number, enters: number, reactionAvailable: boolean, incapacitated?: boolean,
 *   hasLineOfEffect?: boolean|null}>} others  `enters` : l'indice d'entrée (entersAt), -1 si elle n'entre pas.
 * @returns {string[]}
 */
export function reachStrikers(mover, others) {
  if ( mover.teleported ) return [];
  return others.filter(o => (o.enters >= 0) && o.reactionAvailable && !o.incapacitated && (o.hasLineOfEffect !== false)
    && hostileSides(mover, o)).map(o => o.token);
}

/** #433: the conditions that set the Speed to 0 and take every action away: whoever has one is moved by others. */
const CARRIED = Object.freeze(["unconscious", "petrified", "paralyzed"]);

/**
 * #433: is this creature carried or dragged when its token moves, rather than moving by itself? At 0 Hit Points, dead, or under one of
 * the `CARRIED` conditions. Grappled, Restrained, Stunned or Incapacitated alone: no.
 * @param {{key: string, status?: string}|null} blocker   `followBlocker`'s answer (core/movement/follow.mjs; immunities included).
 * @param {number|null} [hp]   Its Hit Points; null when it has none.
 */
export function isCarried(blocker, hp=null) {
  return ((hp !== null) && (hp <= 0)) || (blocker?.key === "dead") || CARRIED.includes(blocker?.status);
}

/**
 * Qui peut tenter une attaque d'opportunité contre une créature qui vient de se déplacer.
 * On compare la position de départ et d'arrivée : sortir de l'allonge puis y revenir dans le même
 * déplacement n'est pas vu (limite assumée).
 * @param {object} mover
 * @param {number} mover.disposition
 * @param {boolean} mover.disengaged   A pris l'action Se désengager ce tour.
 * @param {boolean} mover.teleported   Téléportation ou déplacement forcé : pas d'attaque d'opportunité.
 * @param {boolean} [mover.carried]    Cannot move by itself (`isCarried`): no Opportunity Attack either.
 * @param {Array<{token: string, disposition: number, before: number, after: number, reach: number,
 *   reactionAvailable: boolean, incapacitated?: boolean, hasMeleeAttack: boolean, seesMover?: boolean|null,
 *   hasLineOfEffect?: boolean|null}>} others
 *   `before`, `after` et `reach` dans la même unité ; `seesMover` : « une créature que vous pouvez
 *   voir » (règle 2024) — false l'exclut, null (inconnu) ne l'exclut pas ; `hasLineOfEffect` : peut-elle
 *   frapper celui qui bouge (pas de plancher, de plafond ni d'abri total entre eux — P2, §14.2) ? Même règle.
 * @returns {string[]}  UUID des tokens qui peuvent réagir.
 */
export function opportunityAttackers(mover, others) {
  if ( mover.disengaged || mover.teleported || mover.carried ) return [];
  return others.filter(o =>
    o.hasMeleeAttack && o.reactionAvailable && !o.incapacitated && (o.seesMover !== false) && (o.hasLineOfEffect !== false)
    && hostileSides(mover, o)
    && (o.before <= o.reach + 1e-6) && (o.after > o.reach + 1e-6)
  ).map(o => o.token);
}

/**
 * §479 : pourquoi une créature dont ce déplacement quitte l'allonge n'a PAS d'attaque d'opportunité — la première raison, dans l'ordre
 * des conditions d'`opportunityAttackers` (mêmes entrées). Rien pour celles qui ne quittent pas l'allonge ou qui peuvent attaquer.
 * `notice` : la raison mérite d'être dite au MJ (elle surprend) — un camp Neutre face à un camp Amical ou Hostile sans relation de faction
 * (un monstre resté Neutre ne provoque rien), une créature hostile sans attaque de corps à corps utilisable, ou qui ne voit pas
 * celle qui part. Deux alliés, une Réaction déjà prise, un Désengagement : la règle se lit d'elle-même, rien n'est dit.
 * @returns {Array<{token: string, reason: string, notice: boolean}>}
 */
export function opportunityMisses(mover, others) {
  const out = [];
  for ( const o of others ) {
    if ( !((o.before <= o.reach + 1e-6) && (o.after > o.reach + 1e-6)) ) continue;
    const reason = mover.teleported ? "teleported" : mover.carried ? "carried" : mover.disengaged ? "disengaged"
      : !hostileSides(mover, o) ? "notHostile" : !o.hasMeleeAttack ? "noMelee"
      : o.incapacitated ? "incapacitated" : !o.reactionAvailable ? "noReaction"
      : (o.seesMover === false) ? "cantSee" : (o.hasLineOfEffect === false) ? "noLineOfEffect" : null;
    if ( !reason ) continue;
    const notice = (reason === "notHostile") ? neutralFacing(mover, o) : ((reason === "noMelee") || (reason === "cantSee"));
    out.push({ token: o.token, reason, notice });
  }
  return out;
}

/**
 * Arcana bench C2: can the activity's "attribute" consumption targets be paid (dnd5e `type: "attribute"`, e.g. Vestige Recovery's
 * `spells.pact.value`)? Each target with a fixed positive cost needs that much left at its path; a formula or a negative value (a
 * refund) is not judged here. `valueAt(path)` reads the actor's `system` at `path` (a number, or anything else when absent).
 * @param {Array<{type: string, target: string, value: string|number}>} targets
 * @param {(path: string) => *} valueAt
 * @returns {boolean}
 */
export function attributeTargetsAffordable(targets, valueAt) {
  for ( const t of targets ?? [] ) {
    if ( (t?.type !== "attribute") || !t.target ) continue;
    const cost = Number(t.value);
    if ( !Number.isFinite(cost) || (cost <= 0) ) continue;
    const left = Number(valueAt(t.target));
    if ( Number.isFinite(left) && (left < cost) ) return false;
  }
  return true;
}
