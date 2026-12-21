/**
 * Facts about the state of the creatures and the use at a moment, beside adapter/engine/facts.mjs (which `factsFor` spreads them into):
 * Heroes of Faerun F3 (Bloodied read on the Hit Points, whose turn it is, what the use cost).
 */

import { speedIsZero } from "../../core/movement/movement.mjs";

/** No movement mode left at all (Grappled, Restrained, Paralyzed…: dnd5e sets every speed to 0). */
export function hasNoSpeed(actor) {
  const movement = actor?.system?.attributes?.movement;
  return speedIsZero(movement ? (movement.speeds ?? movement) : null);
}

/**
 * @param {{source?: Actor5e|null, self?: Actor5e|null, usageCost?: string|null}} context
 * @param {{isBloodied: (actor: Actor5e|null) => boolean, ownTurn: (actor: Actor5e|null) => boolean}} readers  What facts.mjs reads on the
 *   actors (passed in, so this file does not import it back).
 */
export function stateFacts({ source=null, self=null, usageCost=null }={}, { isBloodied, ownTurn, lineOfEffect=() => null }) {
  return {
    // The attacker is at half its Hit Points or fewer, read on the Hit Points: the dnd5e « Bloodied » status exists only when the world
    // setting asks for it (`source.hasStatus: "bloodied"` would then never hold).
    "source.bloodied": want => (isBloodied(source) === want),
    // The turn of the creature that reacts or deals the damage (`source.onOwnTurn` is the creature damaged at those moments).
    // F8 C (Boon of Terror): the reactor has line of effect to the source — no Total Cover (or a wall) between them. Unknown (no scene): true.
    "self.lineToSource": want => ((lineOfEffect() ?? true) === want),
    "self.onOwnTurn": want => (ownTurn(self) === want),
    // What the use that dealt the damage cost (`action`, `bonus`, `reaction`, `free`; core/turn/usage-cost.mjs): « as part of the
    // Attack or Magic action » is { "usage.cost": "action" }. Unknown cost: false.
    "usage.cost": cost => (usageCost !== null) && [cost].flat().includes(usageCost)
  };
}
