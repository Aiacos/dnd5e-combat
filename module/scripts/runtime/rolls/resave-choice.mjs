/**
 * §485: replay the saving throw of a borne effect, as a reaction (Indomitable: "at the end of a hostile creature's turn,
 * rerolls the saving throw against an effect or a condition that affects it"). The reaction (step `use`) is already taken by
 * the `enemyTurnEnd` window (runtime/turn/turn-end-reaction.mjs); here, the effect is chosen by the one who plays the creature — its
 * player, failing that the GM (adapter/engine/choices.mjs, same circuit as the choice of an exclusive effect) — then its saving
 * throw is replayed through the usual card (adapter/areas/areas.mjs, `resaveAgainst`, moment "reaction"): on a success, the
 * effect drops. Only one effect: no question. Active GM only.
 */

import { savableEffectsOf } from "../../adapter/engine/facts.mjs";
import { resaveAgainst } from "../../adapter/areas/areas.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { log, loc, notice } from "../shared.mjs";

/** The label of an effect to replay: its name, the item that applied it, the save's DC. */
function optionOf({ effect, activity }) {
  const dc = Number(activity.save?.dc?.value);
  return { id: effect.uuid, label: loc("Resave.Option", { effect: effect.name, item: activity.item?.name ?? "", dc: Number.isFinite(dc) ? dc : "?" }),
    icon: "fa-solid fa-rotate" };
}

/**
 * @param {Actor} actor                 The reactor.
 * @param {TokenDocument} token         Its token.
 * @param {{own: string, advantage?: boolean}} rule  The `resave` step of the Reaction taken.
 * @param {string} name                 The Reaction's name (title of the question).
 * @returns {Promise<boolean>}  Was a save replayed?
 */
export async function resaveChosen(actor, token, rule, name) {
  const candidates = savableEffectsOf(actor);
  if ( !candidates.length || !token ) {
    log(`${name}: ${actor.name} has no effect whose saving throw can be repeated`);
    if ( token ) notice(token, loc("Resave.RienARejouer", { name: actor.name }));
    return false;
  }
  let picked = candidates[0];
  if ( candidates.length > 1 ) {
    const answer = await askChoice(actor, { actor: actor.uuid, item: name, prompt: loc("Resave.Choisir", { name: actor.name }),
      options: candidates.map(optionOf) });
    // Window closed without choosing: the Reaction is taken, the effect the first in the list (like a choice left to the timeout).
    picked = candidates.find(c => c.effect.uuid === answer?.id) ?? candidates[0];
  }
  log(`${name}: ${actor.name} repeats the saving throw against "${picked.effect.name}" (${picked.activity.item?.name ?? "?"})`);
  await resaveAgainst(picked.effect, picked.activity, token, "reaction", { advantage: rule.advantage === true });
  return true;
}
