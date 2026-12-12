/**
 * Turns in a row (content key `extraTurns`): Time Stop — "you take 1d4 + 1 turns in a row, during which you can use actions and
 * move as normal", while "no time passes for other creatures". The number left is noted on the caster. While some are left, the
 * tracker never leaves the caster: "next turn" starts a new turn for the caster alone, so no other creature's turn starts or ends
 * and no round passes. Pure functions.
 */

/**
 * Does "next turn" start another turn for the creature whose turn it is, instead of moving the tracker?
 * @param {{combat: string, left: number}|null|undefined} state  What the creature whose turn it is carries.
 * @param {object} change
 * @param {string} change.combat       The combat being updated.
 * @param {number|undefined} change.direction  The direction of the update: 1 for "next turn" / "next round" (the tracker's own
 *                                             buttons); anything else is the GM setting the turn by hand: it always goes through.
 * @param {boolean} [change.defeated]  The creature is defeated: the sequence stops.
 */
export function holdsTheTurn(state, { combat, direction, defeated=false }) {
  return !!state && (state.combat === combat) && (state.left > 0) && (direction === 1) && (defeated !== true);
}

/**
 * The state after one more turn is taken: one fewer left, and the rank of the turn that starts (1 for the first turn in a row).
 * @param {{combat: string, left: number, taken?: number}} state
 * @returns {{combat: string, left: number, taken: number}}
 */
export function nextExtraTurn(state) {
  return { ...state, left: state.left - 1, taken: (state.taken ?? 0) + 1 };
}

/**
 * The key of a turn of play, for everything counted "once per turn": the tracker's position, and the rank of the turn in a row
 * when the same creature plays again without the tracker moving (0 or absent: the ordinary turn).
 * @param {string} combat
 * @param {{round: number|null, turn: number|null, extra?: number}} entry
 */
export function turnKey(combat, entry) {
  const base = `${combat}.${entry.round}.${entry.turn}`;
  return (entry.extra > 0) ? `${base}+${entry.extra}` : base;
}

/** Did the tracker move forward from `prior` to `current`? (a later round, or the same round and a later turn) */
export function movedForward(prior, current) {
  if ( !prior || !current ) return false;
  return (current.round > prior.round) || ((current.round === prior.round) && (current.turn > prior.turn));
}

/** The errors of the key. Empty = valid. */
export function validateExtraTurns(rule, at) {
  const ok = rule && (typeof rule === "object") && !Array.isArray(rule) && (typeof rule.formula === "string") && rule.formula.trim()
    && Object.keys(rule).every(k => k === "formula");
  return ok ? [] : [`${at}extraTurns: { formula }`];
}
