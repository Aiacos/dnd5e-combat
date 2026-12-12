/**
 * §656: who can follow (§41.3). Following is walking: a creature that cannot move does not follow. Pure: no Foundry.
 *
 * The rule reads what dnd5e itself says stops movement (`CONFIG.DND5E.conditionEffects.noMovement`, applied by
 * `Actor5e#hasConditionEffect`, immunities included): with the 2024 rules Grappled, Paralyzed, Petrified, Restrained and Unconscious
 * ("Speed 0"), with the legacy rules also Stunned and Exhaustion 5. Plus death, and a Speed of 0 in every movement type (an effect that
 * sets it). Incapacitated alone and the 2024 Stunned do not set the Speed to 0: they do not stop following.
 */

/** The conditions named as the reason, most telling first. */
const NAMED = Object.freeze(["unconscious", "petrified", "paralyzed", "stunned", "restrained", "grappled"]);

/**
 * Why this creature cannot follow, or null.
 * @param {object} state
 * @param {boolean} [state.dead]        Dead (status, or 0 HP for a creature without death saves).
 * @param {boolean} [state.noMovement]  dnd5e's `hasConditionEffect("noMovement")`.
 * @param {string[]} [state.statuses]   The creature's statuses, to name the condition.
 * @param {number|null} [state.speed]   Its best speed over every movement type; null when unknown (no check).
 * @returns {{key: "dead"|"condition"|"noMovement"|"noSpeed", status?: string}|null}
 */
export function followBlocker({ dead=false, noMovement=false, statuses=[], speed=null }={}) {
  if ( dead ) return { key: "dead" };
  if ( noMovement ) {
    const status = NAMED.find(s => statuses.includes(s));
    return status ? { key: "condition", status } : { key: "noMovement" };
  }
  if ( (speed !== null) && Number.isFinite(speed) && !(speed > 0) ) return { key: "noSpeed" };
  return null;
}

/** The stable key of a blocker (`dead`, `condition:unconscious`…): what a forced order remembers. */
export const blockerKey = blocker => (blocker ? [blocker.key, blocker.status].filter(Boolean).join(":") : null);

/**
 * Does a follow order still hold? It drops when the follower cannot move for a reason the one who gave the order did not force.
 * @param {{key: string, status?: string}|null} blocker
 * @param {string[]} [forced]  The blocker keys forced when the order was given.
 */
export function followHolds(blocker, forced=[]) {
  return !blocker || (forced ?? []).includes(blockerKey(blocker));
}
