/**
 * The ally's side of the Reaction window (core/items/ally-reaction.mjs): on the client of the creature that decides, the question, then the aim of
 * its teleport. Nothing changes in the world here: the answer (yes or no, and the chosen space) goes back to the GM, who checks it, spends the
 * Reaction, places the effect, moves the token and writes the forced line (runtime/items/ally-reaction.mjs). The exchange is held under the
 * GM's own timeout (`budgetMs`: the window delay, then the aim, stop at a shared deadline); an answer that still comes late is discarded by the GM,
 * and since this side changes nothing and reports nothing, a late answer leaves no trace.
 */

import { needsCheck } from "../../core/engine/requests.mjs";
import { timedWait, windowsUnlimited } from "../../adapter/table/dialogs.mjs";
import { handleNearSpace } from "../movement/teleport.mjs";
import { loc, esc } from "../shared.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";

/**
 * A second caller (the swap of places a Help action allows, runtime/turn/help-swap.mjs) asks only the consent: `kind: "swap"`, no Reaction, no aim.
 * @param {{token: string, name: string, bard: string, distance?: number, units?: string, budgetMs?: number, kind?: "swap"}} payload
 * @returns {Promise<{answer: "yes"|"no", destination: {x: number, y: number, forced: boolean}|null, otherScene?: boolean}|null>}
 *   null: this client cannot answer (not the owner, the token is not here): the GM says so.
 */
export async function handleAllyReaction(payload, { user=null }={}) {
  if ( needsCheck(user) ) return null;   // only the GM asks
  const token = await fromUuid(payload.token);
  const actor = token?.actor;
  if ( !actor?.isOwner ) return null;
  if ( payload.kind === "swap" ) {
    const consent = await timedWait({
      window: { title: loc("Duo.Titre", { name: actor.name }) },
      position: { width: 520 },
      content: `<p>${esc(loc("Duo.Question", { name: actor.name, helper: payload.bard }))}</p>`,
      // « Stay » is the default button and what a window left alone answers: nothing moves without a clear yes.
      buttons: [{ action: "no", label: loc("Duo.Refuser"), icon: "fa-solid fa-xmark", default: true },
        { action: "yes", label: loc("Duo.Accepter"), icon: "fa-solid fa-people-arrows" }]
    }, { fallback: "no", awaiting: { actor, kind: "choice" },
      // Unlimited windows: the window still ends before the GM stops waiting for it (the same shared deadline as the aim of the Reaction window).
      ...((payload.budgetMs && windowsUnlimited()) ? { seconds: Math.max(1, Math.floor(payload.budgetMs / 1000)) } : {}) });
    return { answer: (consent === "yes") ? "yes" : "no", destination: null };
  }
  const until = (payload.budgetMs && !windowsUnlimited()) ? Date.now() + payload.budgetMs : null;
  const scene = token.parent.grid.units;
  const shown = Math.round(lengthIn(payload.distance, payload.units, scene) * 10) / 10;
  const choice = await timedWait({
    window: { title: loc("AllyReaction.Titre", { name: actor.name }) },
    position: { width: 520 },
    content: `<p>${esc(loc("AllyReaction.Question", { name: actor.name, bard: payload.bard, item: payload.name, distance: shown, units: scene }))}</p>`,
    buttons: [{ action: "use", label: loc("AllyReaction.Oui"), icon: "fa-solid fa-bolt", default: true },
      { action: "none", label: loc("NePasReagir"), icon: "fa-solid fa-xmark" }]
  }, { fallback: "none", awaiting: { actor, kind: "reaction" } });
  if ( choice !== "use" ) return { answer: "no", destination: null };
  // No aim without the scene on this canvas: the creature still uses its Reaction, the GM says it stays in place.
  if ( canvas.scene?.id !== token.parent.id ) return { answer: "yes", destination: null, otherScene: true };
  const destination = await handleNearSpace({ token: payload.token, distance: payload.distance, units: payload.units, mustMove: true, item: payload.name, dry: true, until, travel: true });
  return { answer: "yes", destination };
}
