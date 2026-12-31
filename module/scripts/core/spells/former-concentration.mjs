/**
 * #532 (owner's decision of 2026-12-30): the Concentration a cast replaces ends only when that cast is really applied. dnd5e ends it
 * while it pays the use, before what it asks afterwards (where a summoned creature goes, where a teleportation arrives, the roll
 * window): a cast given up there had already destroyed the former spell, its areas and its effects, which nothing can rebuild.
 *
 * The keeper holds, per caster, the one Concentration such a cast is about to end: the end dnd5e asks is refused once, and asked
 * again by the engine when the cast is applied — never when it is given up. Pure: keys are plain strings.
 */

/**
 * Which paid uses may still be given up before they are applied, so that the Concentration they replace is kept meanwhile.
 * @param {object} use
 * @param {boolean} use.replaces     The use begins a Concentration and ends another one.
 * @param {boolean} use.sameSpell    The Concentration it ends is on the same spell (a recast): never kept — two Concentrations on one
 *   spell would be told apart by nothing, and what the new cast creates (its creature, its marks) would be tied to the old one and
 *   leave with it. dnd5e ends the old one as it pays, as before.
 * @param {boolean} use.places       dnd5e places a summoned creature with the mouse after the payment.
 * @param {boolean} use.teleports    The engine aims a teleportation of the caster after the payment.
 * @param {boolean} use.rollWindow   A roll window opens after the payment (attack or damage of the use itself).
 */
export function keepsFormer({ replaces=false, sameSpell=false, places=false, teleports=false, rollWindow=false }={}) {
  if ( !replaces || sameSpell ) return false;
  return places || teleports || rollWindow;
}

export function createFormerKeeper() {
  /** caster → { use, effect, refused } */
  const kept = new Map();

  return {
    /**
     * A paid use that may still be given up is about to end `effect` on `caster`. A former entry of the same caster is over: its
     * effect is returned when its end had been refused, so that the caller ends it (that cast was never settled: taken as applied).
     * @returns {string|null}
     */
    arm(caster, use, effect) {
      const former = kept.get(caster);
      kept.delete(caster);
      if ( caster && use && effect ) kept.set(caster, { use, effect, refused: false });
      return former?.refused ? former.effect : null;
    },

    /** dnd5e is ending `effect` on `caster`: refused, once, when it is the one the armed use replaces. */
    refuses(caster, effect) {
      const entry = kept.get(caster);
      if ( !entry || entry.refused || (entry.effect !== effect) ) return false;
      entry.refused = true;
      return true;
    },

    /**
     * The use is settled. Applied: the effect whose end was refused is returned, to be ended now. Given up: null, it stays.
     * Nothing when this use holds nothing for this caster.
     * @returns {string|null}
     */
    settle(caster, use, applied) {
      const entry = kept.get(caster);
      if ( !entry || (use && (entry.use !== use)) ) return null;
      kept.delete(caster);
      return (applied && entry.refused) ? entry.effect : null;
    },

    /** The use that keeps a Concentration of this caster, or null. */
    keptBy(caster) {
      return kept.get(caster)?.use ?? null;
    }
  };
}
