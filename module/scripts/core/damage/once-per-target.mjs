/**
 * "Once per turn and per target" for a bonus damage part (`preDamageRoll` declaration with `oncePerTurn: "target"`): each creature
 * that is hit takes the extra damage once per turn, whoever's turn it is. The plain `oncePerTurn: true` limits the attacker (the
 * part is rolled once per turn, whatever the target).
 *
 * The mark lives on the attacker, as the other once-per-turn marks do, so two attackers with the same feature count apart: the limit
 * is on the extra damage of that feature. It holds the turn it was written at and the targets that took the damage during it.
 * Pure: the caller reads and writes the mark and gives the turn key.
 */

/** The value that says "once per turn, for each target". */
export const ONCE_PER_TARGET = "target";

/**
 * What a declaration's `oncePerTurn` limits.
 * @param {true|"target"|undefined} value
 * @returns {"attacker"|"target"|null}
 */
export function oncePerTurnScope(value) {
  if ( value === true ) return "attacker";
  return (value === ONCE_PER_TARGET) ? "target" : null;
}

/**
 * Has this target already taken the part this turn?
 * @param {{turn?: string, targets?: string[]}|null|undefined} mark  What the attacker's mark says.
 * @param {string|null} turn    The turn key; null outside a combat (no turn, no limit).
 * @param {string} target       The target's identifier (its token uuid).
 */
export function takenThisTurn(mark, turn, target) {
  if ( !turn || !mark || (mark.turn !== turn) ) return false;
  return (mark.targets ?? []).includes(target);
}

/**
 * The mark once these targets have taken the part this turn: the targets already marked this turn are kept, a mark of an earlier turn
 * starts again.
 * @param {{turn?: string, targets?: string[]}|null|undefined} mark
 * @param {string} turn
 * @param {string[]} targets
 * @returns {{turn: string, targets: string[]}}
 */
export function markTargets(mark, turn, targets) {
  const kept = (mark?.turn === turn) ? (mark.targets ?? []) : [];
  return { turn, targets: [...new Set([...kept, ...targets])] };
}
