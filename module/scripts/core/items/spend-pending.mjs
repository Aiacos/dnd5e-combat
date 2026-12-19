/**
 * Uses spent without a cost of their own, waiting for the action they belong to (Heroes of Faerun lot F7, brick 1: `afterItem.spends`, reading A
 * of Q1 of the sheet). A sorcery point is not always paid by the card that is on the table: a Metamagic option costs no action and is held for
 * the next spell; Psionic Sorcery and "regain a use" do the same. A spend the card pays by an Action or a Bonus Action counts at once; a spend
 * with no cost of its own waits, and counts with the next card of the SAME turn that is paid by an Action or a Bonus Action. Pure.
 */

const PAID = ["action", "bonus"];
/** Outside a combat there is no turn: a waiting spend lasts this long, in seconds of world time. */
export const PENDING_SECONDS = 60;

/** Is the mark still good now (same turn in a combat; a short while outside one)? */
export function pendingHolds(mark, { turn=null, now=0 }={}) {
  if ( !mark || !mark.spent || (typeof mark.spent !== "object") ) return false;
  if ( turn ) return mark.turn === turn;
  return !mark.turn && Number.isFinite(mark.at) && ((now - mark.at) <= PENDING_SECONDS) && (now >= mark.at);
}

const add = (a, b) => { const out = { ...a }; for ( const [k, n] of Object.entries(b ?? {}) ) out[k] = (out[k] ?? 0) + n; return out; };
const positive = map => Object.fromEntries(Object.entries(map ?? {}).filter(([, n]) => n > 0));

/**
 * What a card makes of the spends.
 * @param {{own?: Object<string, number>, mark?: object|null, paid?: string|null, castTime?: string|null}} card  The uses this card spent by item
 *   identifier; the waiting mark (`{ turn, at, spent }`); the cost really paid ("action", "bonus", "reaction", "free"), null when unknown; its activation.
 * @param {{turn?: string|null, now?: number}} when  The turn key (null outside a combat) and the world time.
 * @returns {{spent: Object<string, number>, mark: object|null}}  `spent`: what the card counts now (for `afterItemMatches`); `mark`: what waits.
 */
export function settleSpends({ own, mark, paid=null, castTime=null }, { turn=null, now=0 }={}) {
  const waiting = pendingHolds(mark, { turn, now }) ? mark.spent : {};
  const mine = positive(own);
  const cost = paid ?? castTime;
  if ( PAID.includes(cost) ) return { spent: add(waiting, mine), mark: null };
  // A Reaction has its own cost and is not an Action or a Bonus Action: what it spends counts for nothing, and what waited stays.
  if ( cost === "reaction" ) return { spent: {}, mark: Object.keys(waiting).length ? mark : null };
  if ( !Object.keys(mine).length ) return { spent: {}, mark: Object.keys(waiting).length ? mark : null };
  return { spent: {}, mark: { turn, at: now, spent: add(waiting, mine) } };
}
