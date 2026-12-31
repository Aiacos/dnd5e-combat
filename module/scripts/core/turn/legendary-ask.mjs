/**
 * Legendary actions asked of the GM between turns (world setting `legendaryActions` on "ask", runtime/turn/legendary-ask.mjs). A legendary
 * action is taken "immediately after another creature's turn": the turn that ends is held and the GM is asked. Nobody acts: the turn passes. An
 * action is taken: once it is settled, the turn waits for the GM's "next turn". What decides — which turn ends are held, who is asked, about
 * what, when the action is over, whose press passes the turn — is here. Pure functions.
 */

import { STEPS, settled } from "../engine/action.mjs";
import { cannotReact } from "./reaction-loss.mjs";

/** Once everything is quiet, the action is over after this long (the next ray, a reaction window, start sooner). */
export const SETTLE_MS = 1800;
/** After a use, this long without a resolution means there is nothing to resolve. */
export const NO_CARD_MS = 2500;
/** A use that has not begun this long after the button did not start. */
export const BEGIN_MS = 4000;
/** Whatever happens, one action is not waited for longer than this. */
export const HOLD_MAX_MS = 10 * 60 * 1000;

/** The key of the turn an update was cancelled for: by combatant, whose rank shifts when another one leaves the tracker. */
export const holdKey = ({ combatId, round, combatantId }) => `${combatId}.${round}.${combatantId}`;

/**
 * Is the fight still at the turn this update was cancelled for?
 * @param {{started: boolean, round: number, combatantId: string|null}|null} at  Where the fight is now; null when it is gone.
 * @param {{round: number, combatantId: string}} asked
 */
export const stillAt = (at, asked) => !!at?.started && (at.round === asked.round) && (at.combatantId === asked.combatantId);

/**
 * Is this update of the tracker one the GM may be asked about first? Only a move forward by "next turn" / "next round": back, a turn set by
 * hand and the skip of a defeated NPC (no direction) always go through, and so does our own write (`answered`).
 * @param {object} update
 * @param {boolean} update.ask       The setting is on "ask".
 * @param {boolean} update.gm        A GM is connected and active.
 * @param {number|undefined} update.direction  The direction of the update: 1 for "next turn" / "next round".
 * @param {boolean} [update.answered]  The question was answered: this is the update that had been cancelled.
 * @param {boolean} [update.event]   The turn that ends is an event's of the initiative.
 * @param {boolean} [update.piloted] The turn that ends is a piloted object's (its skipped turn): no creature's turn ends.
 */
export function holdable({ ask, gm, direction, answered=false, event=false, piloted=false }) {
  return !!ask && !!gm && (direction === 1) && !answered && !event && !piloted;
}

/**
 * The creatures asked about when a turn ends, in the order given (the tracker's).
 * @param {Array<{id: string, npc: boolean, ends?: boolean, event?: boolean, defeated?: boolean, hp?: number, statuses?: Iterable<string>,
 *   player?: boolean, options: number}>} creatures  `ends`: its own turn ends; `player`: a connected player plays it, the action is theirs to
 *   take; `options`: how many legendary actions it may take now.
 * @returns {string[]}  Their ids.
 */
export function askedAbout(creatures) {
  return creatures.filter(c => c.npc && !c.ends && !c.event && !c.defeated && ((c.hp ?? 1) > 0) && !c.player
    && !cannotReact({ statuses: c.statuses ?? [] }) && (c.options > 0)).map(c => c.id);
}

/**
 * Is this activity one of the question's buttons?
 * @param {{type: string|null, cost: number, copy?: boolean, refused?: boolean}} activity  `copy`: it belongs to the spell copy a "cast"
 *   activity casts (the feature is the button); `refused`: the legality of the use says no (one already this turn, not before its next turn).
 * @param {number} left  The legendary actions the creature has left.
 */
export function offered({ type, cost, copy=false, refused=false }, left) {
  return (type === "legendary") && !copy && !refused && (cost <= left);
}

/**
 * What the cancelled update writes now: when a combatant left or joined the tracker meanwhile, the same step from the new rank. Built from
 * `asked`, which another client may have sent: never more than the next round, never back.
 * @param {{round: number, turn: number, changes: {round?: number, turn?: number}}} asked  Where the fight was, and what was asked.
 * @param {{turn: number, count: number}} now  The rank of the same combatant, and how many there are.
 * @returns {{round: number, turn: number}}
 */
export function changesNow({ round, turn, changes }, now) {
  if ( changes.round > round ) return { round: round + 1, turn: Math.min(changes.turn || 0, now.count - 1) };
  const next = now.turn + Math.max(1, (changes.turn - turn) || 0);
  return (next < now.count) ? { round, turn: next } : { round: round + 1, turn: 0 };
}

/**
 * Before the use has left: null while it is waited for, "not started" when it was given up (or never began), "settled" when it was wasted.
 * @param {{begun: number, ended: string|null, openUses: number, returned: boolean, elapsed: number}} use  `ended`: why it ended without being
 *   used (core/engine/lifecycle.mjs); `returned`: `activity.use()` is over; `elapsed`: milliseconds since the button.
 * @returns {"not started"|"settled"|null}
 */
export function startOutcome({ begun, ended, openUses, returned, elapsed }) {
  if ( ended && !openUses ) return (ended === "wasted") ? "settled" : "not started";
  return (!begun && returned && (elapsed > BEGIN_MS)) ? "not started" : null;
}

/**
 * After the use has left: is there still something to wait for?
 * @param {object} state
 * @param {number} [state.openUses]     Uses open on this client.
 * @param {string[]} [state.steps]      The step of every resolution published since the button.
 * @param {number} [state.windows]      Windows of the engine's line, open or waiting (core/table/window-line.mjs).
 * @param {number} [state.questions]    Questions open at a player's.
 * @param {boolean} [state.teleport]    A landing is being chosen.
 * @param {number} [state.attacksLeft]  Attacks the action announced and that are still to be made.
 * @param {{sinceUse: number, sinceStep: number, sinceQuiet: number, followMs: number}} clock  Milliseconds since the use left, since the
 *   last step of anything, since nothing is waited for; and how long an announced attack is waited for without a step.
 * @returns {"busy"|"follow"|"quiet"|"settled"}
 */
export function settleState({ openUses=0, steps=[], windows=0, questions=0, teleport=false, attacksLeft=0 }, clock) {
  if ( openUses || windows || questions || teleport || steps.some(step => !settled(step) && (step !== STEPS.UNDONE))
    || (!steps.length && (clock.sinceUse < NO_CARD_MS)) ) return "busy";
  if ( attacksLeft > 0 ) return (clock.sinceStep > clock.followMs) ? "settled" : "follow";
  return (clock.sinceQuiet >= SETTLE_MS) ? "settled" : "quiet";
}

/** Given up before it left (aiming cancelled, window closed): the question comes back, once. `asked`: how many times it was put. */
export const asksAgain = (outcome, asked) => (outcome === "not started") && (asked < 2);

/** Was the legendary action taken? Not when it was given up before it left, nor when the turn went on without it. */
export const actionTaken = outcome => ["settled", "released", "long"].includes(outcome);

/**
 * Is the GM's client asked about this "next turn"? When it was already (End Turn pressed twice), when a creature may act, and, for a player,
 * when one has just acted: the action may still be under way there, and a player's press must not pass the turn before the GM's.
 * @param {{asked: boolean, candidates: number, acted: boolean, byGM: boolean}} press
 */
export const concernsGM = ({ asked, candidates, acted, byGM }) => asked || (candidates > 0) || (acted && !byGM);

/**
 * The questions are over: does the turn wait for a "next turn" of the GM? Only after an action, and not when the GM pressed since the last one
 * began ("enough"): that press is the one that passes the turn. So one press moves one turn, whenever it comes.
 * @param {Array<{outcome: string|null, pressed: boolean}>} played  The actions chosen, in order; `pressed`: the GM pressed "next turn" meanwhile.
 */
export function waitsForPress(played) {
  const last = played.findLastIndex(p => actionTaken(p.outcome));
  return (last >= 0) && !played.slice(last).some(p => p.pressed);
}

/**
 * "Next turn" while the turn waits after an action: the GM's passes it. A player's does not (a double click on "End Turn" would pass the turn
 * just before the GM's own press, which would then end the next creature's), unless no GM is there to press.
 * @param {{byGM: boolean, gm: boolean}} press  `byGM`: a GM presses; `gm`: a GM is connected and active.
 */
export const pressPasses = ({ byGM, gm }) => byGM || !gm;
