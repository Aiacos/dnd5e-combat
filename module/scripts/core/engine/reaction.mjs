/**
 * Reactions (SPEC §7): a window opens at a precise moment of a resolution, and only if
 * someone can answer it. Pure functions, no dependency on Foundry.
 *
 * Known windows:
 *  - "isHit"        the attack has just hit the creature, before damage (Shield)
 *  - "isDamaged"    the creature has just taken damage (Hellish Rebuke)
 *  - "leavesReach"  a hostile creature leaves reach (Opportunity Attack)
 */

import { hostileSides, neutralFacing } from "../table/factions.mjs";

/** Are two sides opposed? (defined with factions, §181; re-exported here for earlier callers) */
export { areHostile } from "../table/factions.mjs";

/**
 * The reactions a creature can offer in a window.
 * @param {Array<{on: string[]}>} declared   Canonical declarations of its items (core/engine/triggers.mjs).
 * @param {string} window
 * @param {{reactionAvailable: boolean, incapacitated?: boolean}} state
 */
export function eligibleReactions(declared, window, { reactionAvailable, incapacitated=false }) {
  if ( incapacitated ) return [];
  // §129: a `free` declaration does not cost the Reaction (Lucky): offered even when the Reaction is taken.
  return declared.filter(r => r.on.includes(window) && (reactionAvailable || (r.free === true)));
}

/**
 * #533: the reactions to damage a creature dealt to itself (its own spell's area). One turned against the source (Hellish Rebuke) would strike the
 * reactor: not offered. The others stay — they protect it (Absorb Elements) or move it, whoever dealt the damage.
 * @template {{targetSource?: boolean}} T
 * @param {T[]} options
 * @param {boolean} ownDamage  Is the source of the damage the reactor itself?
 * @returns {T[]}
 */
export function againstOthers(options, ownDamage) {
  return ownDamage ? options.filter(o => !o.targetSource) : options;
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
 * §136: the first step of a path that ENTERS a reach (from farther away to within range) — the index of the position reached,
 * or -1. A creature that starts already in range does not enter it.
 * @param {number[]} distances  The distance at each position of the path, start included.
 * @param {number} reach
 */
export function entersAt(distances, reach) {
  for ( let n = 0; n < distances.length - 1; n++ ) {
    if ( (distances[n] > reach + 1e-6) && (distances[n + 1] <= reach + 1e-6) ) return n + 1;
  }
  return -1;
}

/** Is this point of a path reached by falling (dnd5e's `fall` action)? */
export const isFall = point => point?.action === "fall";

/**
 * The points of a path that count for reactions: of a fall, only where it ends. Nobody stops in midair — the core adds a point every
 * square of the way down, and a readied action would hold the creature there.
 * @template {{action?: string}} T
 * @param {T[]} path
 * @returns {T[]}
 */
export function withoutMidair(path) {
  return path.filter((point, n) => !(isFall(point) && isFall(path[n + 1])));
}

/**
 * The step of a path that LEAVES a reach: the index of the last position within it, or -1. A fall does not count (2024 rule: no
 * Opportunity Attack against a creature moved without its movement, action, Bonus Action or Reaction).
 * @param {number[]} distances  The distance at each position of the path, start included.
 * @param {number} reach
 * @param {boolean[]} [falls]   Is each position reached by falling?
 */
export function leavesAt(distances, reach, falls=[]) {
  return distances.findIndex((d, n) => (d <= reach + 1e-6) && (distances[n + 1] > reach + 1e-6) && !falls[n + 1]);
}

/**
 * #540: how many times a path still leaves (or enters) a reach. It names a crossing by its rank from the path's end: the core may add or
 * shift points when a path is started again (the edges of a region), the number of crossings left does not change.
 * @param {number[]} distances  The distance at each position of the path, start included.
 * @param {number} reach
 * @param {{entering?: boolean, falls?: boolean[]}} [options]  `falls`: as `leavesAt`; a fall does enter.
 */
export function crossingsLeft(distances, reach, { entering=false, falls=[] }={}) {
  const within = distances.map(d => d <= reach + 1e-6);
  return within.filter((now, n) => (n > 0) && (now !== within[n - 1]) && (now === entering) && (entering || !falls[n])).length;
}

/**
 * §136: Polearm Master, Reactive Strike — "you can take a Reaction to make a melee attack against a
 * creature that enters the reach you have with that weapon". This is not an Opportunity Attack: Disengage does not
 * avoid it. A teleportation does not enter reach "into" it by moving (accepted limit, like the Opportunity Attack).
 * @param {{disposition: number, teleported: boolean}} mover
 * @param {Array<{token: string, disposition: number, enters: number, reactionAvailable: boolean, incapacitated?: boolean,
 *   hasLineOfEffect?: boolean|null}>} others  `enters`: the entry index (entersAt), -1 if it does not enter.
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
 * Who can attempt an Opportunity Attack against a creature that has just moved.
 * The start and end positions are compared: leaving the reach then coming back into it in the same
 * movement is not seen (accepted limit).
 * @param {object} mover
 * @param {number} mover.disposition
 * @param {boolean} mover.disengaged   Took the Disengage action this turn.
 * @param {boolean} mover.teleported   Teleportation or forced movement: no Opportunity Attack.
 * @param {boolean} [mover.carried]    Cannot move by itself (`isCarried`): no Opportunity Attack either.
 * @param {Array<{token: string, disposition: number, before: number, after: number, reach: number,
 *   reactionAvailable: boolean, incapacitated?: boolean, hasMeleeAttack: boolean, seesMover?: boolean|null,
 *   hasLineOfEffect?: boolean|null}>} others
 *   `before`, `after` and `reach` in the same unit; `seesMover`: "a creature that you can
 *   see" (2024 rule) — false excludes it, null (unknown) does not; `hasLineOfEffect`: can it
 *   strike the one that moves (no floor, ceiling or Total Cover between them — P2, §14.2)? Same rule.
 * @returns {string[]}  UUIDs of the tokens that can react.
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
 * §479: why a creature whose movement leaves its reach has NO Opportunity Attack — the first reason, in the order
 * of the conditions of `opportunityAttackers` (same entries). Nothing for those that do not leave reach or that can attack.
 * `notice`: the reason deserves to be told to the GM (it is surprising) — a Neutral side facing a Friendly or Hostile side with no
 * faction relation (a monster that stayed Neutral provokes nothing), a hostile creature with no usable melee attack, or that does
 * not see the one leaving. Two allies, a Reaction already taken, a Disengage: the rule reads itself, nothing is said.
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
