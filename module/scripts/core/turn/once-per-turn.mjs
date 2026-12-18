/**
 * "Once per turn" on a trigger that answers by itself (Heroes of Faerun F4, Death Armor: the creature that hits the bearer in melee takes
 * damage, once per turn). The turn is any creature's turn (the key of the turn of play, adapter/turn/turn.mjs `currentTurnKey`); the mark
 * holds the key it was written at. Outside a combat there is no turn, so no limit — as every mark of the Core.
 * Pure: the caller reads and writes the mark.
 */

/**
 * Is this declaration a retaliation: moment `isHit` alone, with at least one `damage` or `save` step aimed at the attacker?
 * @param {{on?: string[], do?: object[]}} declaration  A normalised declaration.
 */
export function isRetaliation(declaration) {
  const on = declaration?.on ?? [];
  return (on.length === 1) && (on[0] === "isHit")
    && Array.isArray(declaration.do) && declaration.do.some(s => s && ["damage", "save"].includes(s.type) && (s.to === "source"));
}

/**
 * Was the mark written during this turn?
 * @param {string|null|undefined} mark  The key stored on the effect (or the actor).
 * @param {string|null} turnKey         The key of the turn in progress; null outside a combat.
 */
export function spentThisTurn(mark, turnKey) {
  return !!turnKey && (mark === turnKey);
}
