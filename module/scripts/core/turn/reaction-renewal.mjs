/**
 * Issue #531: the Reaction comes back at the start of the creature's turn, but a Reaction taken when an enemy ENDS its turn belongs to the time
 * before. When the reactor acts next, both happen at the same change of turn: its budget is renewed before its answer is spent. The renewed
 * budget therefore keeps what the Reaction was just before (`former`) and which turn end it follows (`renewedAfter`), and a late answer is
 * judged and spent there. Pure functions.
 *
 * @typedef {object} TurnEndMoment  What an `enemyTurnEnd` window notes about the turn that has just ended.
 * @property {string|null} turn     Its key ("one Reaction per turn").
 * @property {string|null} mark     Its end (`turnEndMark`), as the budgets renewed there carry it.
 * @property {string|null} stamp    The `renewedAfter` of the reactor's budget when the window opened.
 */
import { reactionAvailable, refundUse } from "./turn.mjs";

/**
 * The mark of a turn's end: its key and the creature whose turn it was; null without a creature (before the first turn).
 * @param {string|null} key  The turn's key (`turnKey`).
 * @param {string|null} [combatantId]
 */
export function turnEndMark(key, combatantId=null) {
  return (key && combatantId) ? `${key}@${combatantId}` : null;
}

/**
 * The budget of the creature whose turn begins. The same change of turn announced twice keeps what the first one noted; so does going back
 * a turn, which ends no turn.
 * @param {object} before  The budget it had.
 * @param {object} fresh
 * @param {string|null} mark  The turn end it follows, or null (start of combat).
 * @param {{back?: boolean}} [options]
 */
export function renewBudget(before, fresh, mark, { back=false }={}) {
  if ( back || (mark && (before.renewedAfter === mark)) ) {
    return { ...fresh, renewedAfter: before.renewedAfter ?? null, former: before.former ?? null };
  }
  const { reaction, reactedAt=null, renewedAfter=null } = before;
  return { ...fresh, renewedAfter: mark ?? null, former: mark ? { reaction, reactedAt, renewedAfter } : null };
}

/**
 * Going back a turn, for the creature whose turn had begun too early: its Reaction is again what it was before. Null when that turn did not
 * begin at the end of the turn gone back to.
 */
export function undoRenewal(budget, mark) {
  if ( !mark || !budget?.former || (budget.renewedAfter !== mark) ) return null;
  return { ...budget, ...budget.former, former: null };
}

/** Has this budget been renewed since the moment (or at it)? */
function renewedSince(budget, { mark, stamp }) {
  return !!budget.former && ((budget.renewedAfter === mark) || ((budget.renewedAfter ?? null) !== (stamp ?? null)));
}

/** Is a Reaction available at that turn end? */
export function reactionAvailableAt(budget, moment) {
  return reactionAvailable(renewedSince(budget, moment) ? { ...budget, ...budget.former } : budget, moment.turn);
}

/**
 * The budget after a Reaction taken at that turn end: `after` is what the use would leave if it were taken now. Renewed since, only the Reaction
 * of before is spent; the new turn keeps its own, and its one spell with a slot.
 */
export function spendAtTurnEnd(before, after, moment) {
  if ( !renewedSince(before, moment) ) return { ...after, reactedAt: moment.turn };
  return { ...after, reaction: before.reaction, reactedAt: before.reactedAt ?? null, slotCast: before.slotCast,
    former: { ...before.former, reaction: Math.max(0, before.former.reaction - 1), reactedAt: moment.turn } };
}

/**
 * Gives back a cancelled use (`refundUse`). Renewed since that use, the budget has nothing left to give back: the turn is whole already. A
 * Reaction spent on `former` comes back there.
 */
export function refundAcrossRenewal(current, before, after) {
  if ( (current.renewedAfter ?? null) !== (after.renewedAfter ?? null) ) return current;
  const next = refundUse(current, before, after);
  const given = (before.former?.reaction ?? 0) - (after.former?.reaction ?? 0);
  if ( (given > 0) && current.former ) next.former = { ...current.former, reaction: current.former.reaction + given, reactedAt: before.former.reactedAt };
  return next;
}
