/**
 * Ce qui, sur la scène, n'est pas une créature (SPEC §16.60) : un objet piloté par le moteur (Arme spirituelle, Sphère de
 * feu : flag `dnd5e-combat.object`, §16.15). Ni cible, ni obstacle, ni allié, ni ennemi ; il ne donne pas d'abri et ne subit
 * pas de zone. (Jusqu'à la 0.149 : aussi un tas d'objets au sol d'Item Piles, un token — retiré au §44 ; ce qu'une créature
 * lâche est posé par un module voisin, qui en fait une région et une tuile.)
 */

import { MODULE_ID } from "../../constants.mjs";

/**
 * Les types d'acteur de dnd5e qui ne sont jamais une créature : un groupe (le contenant de butin d'un module voisin, le groupe
 * d'aventuriers) et une rencontre. §260 : posés sur une scène, ils étaient pris dans les zones, qui attendaient pour toujours leur
 * sauvegarde.
 */
const NON_CREATURE_TYPES = Object.freeze(["group", "encounter"]);

/** §271 : un piège du Guide du maître 2024 — un PNJ au type de créature personnalisé « Trap » (ou « Piège »), même posé sans la marque. */
const TRAP_TYPE = /^(traps?|pièges?)$/i;
const isTrapActor = actor => (actor?.system?.details?.type?.value === "custom") && TRAP_TYPE.test(String(actor.system.details.type.custom ?? "").trim());

/** Pas une créature : objet piloté, acteur d'un type qui n'en est jamais une, ou piège. */
export function isObjectToken(token) {
  return !!token?.flags?.[MODULE_ID]?.object || NON_CREATURE_TYPES.includes(token?.actor?.type) || isTrapActor(token?.actor);
}

/**
 * Can this object's token be struck? A neighbour module says so with the token flag `flags.dnd5e-combat.attackable: true` (a destructible
 * trap; AOE-221, STK-103): it is then aimed at, attacked by a click or from the menu, hurt by an area. It stays an object for all the
 * rest: never a combatant (TRN-162), no reaction of its own nor to it (REA-117), in no list of creatures (AOE-222). Remove the flag and it
 * is as before. The module answers for the token's Hit Points, its disposition (a click attacks an enemy) and the conditions it refuses.
 * No effect on a creature, which needs no mark.
 */
export const isAttackableObject = token => (token?.flags?.[MODULE_ID]?.attackable === true) && isObjectToken(token);

/** An object nothing strikes: every object, unless marked attackable. What damages all that stands in a place asks this one. */
export const cannotBeStruck = token => isObjectToken(token) && !isAttackableObject(token);
