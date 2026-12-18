/**
 * The ally's side of the Reaction window (core/items/ally-reaction.mjs): on the client of the creature that decides, the question, then the aim of
 * its teleport. Nothing changes in the world here: the answer (yes or no, and the chosen space) goes back to the GM, who spends the Reaction,
 * places the effect and moves the token (runtime/items/ally-reaction.mjs). The window closes at the world's delay (a "no"), so an answer can
 * never arrive after the GM gave up.
 */

import { needsCheck } from "../../core/engine/requests.mjs";
import { timedWait } from "../../adapter/table/dialogs.mjs";
import { handleNearSpace } from "../movement/teleport.mjs";
import { loc, esc } from "../shared.mjs";

/**
 * @param {{token: string, name: string, bard: string, distance: number, units: string}} payload
 * @returns {Promise<{answer: "yes"|"no", destination: {x: number, y: number, forced: boolean}|null}|null>}
 */
export async function handleAllyReaction(payload, { user=null }={}) {
  if ( needsCheck(user) ) return null;   // only the GM asks
  const token = await fromUuid(payload.token);
  const actor = token?.actor;
  if ( !actor?.isOwner ) return null;
  const choice = await timedWait({
    window: { title: loc("AllyReaction.Titre", { name: actor.name }) },
    position: { width: 520 },
    content: `<p>${esc(loc("AllyReaction.Question", { name: actor.name, bard: payload.bard, item: payload.name, distance: payload.distance, units: payload.units }))}</p>`,
    buttons: [{ action: "use", label: loc("AllyReaction.Oui"), icon: "fa-solid fa-bolt", default: true },
      { action: "none", label: loc("NePasReagir"), icon: "fa-solid fa-xmark" }]
  }, { fallback: "none", awaiting: { actor, kind: "reaction" } });
  if ( choice !== "use" ) return { answer: "no", destination: null };
  const destination = await handleNearSpace({ token: payload.token, distance: payload.distance, units: payload.units, mustMove: true, item: payload.name, dry: true });
  return { answer: "yes", destination };
}
