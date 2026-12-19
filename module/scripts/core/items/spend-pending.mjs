/**
 * Uses spent without a cost of their own, waiting for the action they belong to (Heroes of Faerun lot F7, brick 1: `afterItem.spends`, reading A
 * of Q1 of the sheet). A sorcery point is not always paid by the card that is on the table: a Metamagic option costs no action and is held for
 * the next spell; Psionic Sorcery and "regain a use" do the same. A spend the card pays by an Action or a Bonus Action counts at once; a spend
 * with no cost of its own waits, and counts with the next card of the SAME turn that is paid by an Action or a Bonus Action. Pure.
 *
 * What waits is not kept apart: the card that spent it carries a mark (`spendWait: { turn, at }`) and the waiting points are read again from
 * that card's own consumption record. A card refunded (dnd5e empties its record) or deleted (the GM's cancel) therefore takes its points
 * back with it, and nothing is left behind.
 */

const PAID = ["action", "bonus"];
/** Outside a combat there is no turn: a waiting spend lasts this long, in seconds of world time. */
export const PENDING_SECONDS = 60;

/** Is the mark of a waiting card still good now (same turn in a combat; a short while outside one)? */
export function pendingHolds(mark, { turn=null, now=0 }={}) {
  if ( !mark ) return false;
  if ( turn ) return mark.turn === turn;
  return !mark.turn && Number.isFinite(mark.at) && ((now - mark.at) <= PENDING_SECONDS) && (now >= mark.at);
}

const add = (a, b) => { const out = { ...a }; for ( const [k, n] of Object.entries(b ?? {}) ) out[k] = (out[k] ?? 0) + n; return out; };
const positive = map => Object.fromEntries(Object.entries(map ?? {}).filter(([, n]) => n > 0));
const some = map => Object.keys(map).length > 0;

/**
 * What a card makes of the spends.
 * @param {{own?: Object<string, number>, waiting?: Object<string, number>, paid?: string|null, castTime?: string|null}} card  The uses this card
 *   spent by item identifier; the uses of earlier cards of this turn that wait (already checked against their mark); the cost really paid
 *   ("action", "bonus", "reaction", "free"), null when unknown; its activation.
 * @returns {{spent: Object<string, number>, wait: boolean, release: boolean}}  `spent`: what the card counts now (for `afterItemMatches`);
 *   `wait`: this card's own uses now wait (mark it); `release`: the waiting cards were counted (clear their mark).
 */
export function settleSpends({ own, waiting, paid=null, castTime=null }) {
  const mine = positive(own);
  const held = positive(waiting);
  const cost = paid ?? castTime;
  if ( PAID.includes(cost) ) return { spent: add(held, mine), wait: false, release: some(held) };
  // A Reaction has its own cost and is not an Action or a Bonus Action: what it spends counts for nothing, and what waited stays.
  if ( (cost === "reaction") || !some(mine) ) return { spent: {}, wait: false, release: false };
  return { spent: {}, wait: true, release: false };
}
