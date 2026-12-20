/**
 * Heroes of Faerun F8: the one reader of « Bloodied » on an actor (user's decision of 2026-12-20: 0 Hit Points counts everywhere).
 * Read on the Hit Points, never on the dnd5e status (which exists only when the world setting asks for it). The rule itself is
 * `isBloodiedHp` (core/characters/feats.mjs); this only reads dnd5e's `effectiveMax` and `bloodied` threshold off the actor.
 */
import { isBloodiedHp } from "../../core/characters/feats.mjs";

/**
 * @param {Actor5e|null|undefined} actor
 * @returns {boolean}
 */
export function isBloodiedActor(actor) {
  const hp = actor?.system?.attributes?.hp;
  if ( !hp ) return false;
  // 0 Hit Points counts, a corpse does not (same read as adapter/movement `isDefeated`).
  if ( actor.statuses?.has(CONFIG.specialStatusEffects.DEFEATED) ) return false;
  return isBloodiedHp({ value: hp.value ?? 0, effectiveMax: hp.effectiveMax ?? ((hp.max ?? 0) + (hp.tempmax ?? 0)), threshold: hp.bloodied });
}

/** A status the facts read: « bloodied » comes from the Hit Points (see above), any other from the actor's statuses. */
export const hasStatusRead = (actor, status) => (status === "bloodied") ? isBloodiedActor(actor) : (actor?.statuses?.has(status) === true);
