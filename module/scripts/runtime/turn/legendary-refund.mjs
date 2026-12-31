/**
 * §884: the marks of a legendary action, written when it is used (runtime/turn/turn.mjs) and taken back when the use is given up before
 * it is applied (runtime/engine/cancel.mjs) — otherwise the creature « already took a legendary action » with an action it never took.
 * A later action of the same creature keeps its own marks. Kept on the client that used it, which is the one that gives it up; forgotten on a reload, like the wait itself.
 */

import { handOver, legendaryUndo } from "../../core/turn/legendary-refund.mjs";
import { log } from "../shared.mjs";

/** Usage message id → `{ actor, update, former, written }`. */
const taken = new Map();

/** Writes what a legendary action costs, and keeps what it replaced for `refundLegendary`. */
export async function takeLegendary(actor, message, update) {
  const former = Object.fromEntries(Object.keys(update).map(path => [path, foundry.utils.deepClone(foundry.utils.getProperty(actor, path))]));
  const written = actor.update(update);
  if ( message?.id ) {
    if ( taken.size >= 50 ) taken.delete(taken.keys().next().value);
    taken.set(message.id, { actor, update, former, written });
  }
  await written;
}

/** The use of this card is given up: what `takeLegendary` wrote for it is taken back, once. */
export async function refundLegendary(message) {
  const entry = taken.get(message?.id);
  if ( !entry ) return;
  const uses = [...taken.values()];
  const later = uses.slice(uses.indexOf(entry) + 1).filter(use => use.actor === entry.actor);
  taken.delete(message.id);
  const { actor, former, written } = entry;
  const update = handOver(entry, later);
  await written;   // given up at once: the marks may still be on their way
  const { set, remove } = legendaryUndo(update, former, path => foundry.utils.getProperty(actor, path));
  const { ForcedDeletion } = foundry.data.operators;
  await actor.update({ ...set, ...Object.fromEntries(remove.map(path => [path, new ForcedDeletion()])) });
  log(`${actor.name}: legendary action given back (action cancelled before any roll)`);
}
