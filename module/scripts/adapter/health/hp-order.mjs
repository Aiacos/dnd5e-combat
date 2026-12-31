/**
 * Journal §892 — one Hit Point change at a time per creature, on this client (core/health/hp-order.mjs): what the engine applies to a creature
 * — damage, healing, Temporary Hit Points — waits for the previous application to the same creature, then reads its sheet.
 *
 * The key is the actor's uuid: two tokens of one linked actor share their Hit Points and their queue; an unlinked token has its
 * own (`Scene.….Token.….Actor.…`, which resolves to the token's actor of the moment — client/documents/token.mjs:1625-1630).
 *
 * Never await, inside `task`, another application to the SAME creature made through this file: it would wait for itself.
 */

import { hpOrder } from "../../core/health/hp-order.mjs";

const inTurn = hpOrder({ find: uuid => fromUuidSync(uuid, { strict: false }) ?? null });

/**
 * Runs `task(actor)` in the creature's turn, with the sheet as it is at that moment.
 * @param {Actor} actor
 * @param {(actor: Actor) => Promise<any>} task
 * @returns {Promise<any>}  What `task` returns; null when the creature was deleted meanwhile (`task` is then not run).
 */
export function inHpOrder(actor, task) {
  // A uuid that resolves to something other than a sheet (a compendium index entry): the sheet we were given.
  return inTurn(actor.uuid, now => task((typeof now.applyDamage === "function") ? now : actor));
}

/**
 * dnd5e's `actor.applyDamage(damages, options)`, in the creature's turn. Same arguments, same result; null when the creature
 * was deleted meanwhile.
 */
export function applyDamageInOrder(actor, damages, options={}) {
  return inHpOrder(actor, now => now.applyDamage(damages, options));
}
