/**
 * Heroes of Faerun F3: the declarations marked `silent` (core/engine/triggers.mjs, SILENT_MOMENTS) play with no window — a free use on
 * the creature itself, such as the mark a feat places on its own bearer after damage. Nothing there is a choice, so nothing is asked.
 */

import { log } from "../shared.mjs";
import { askReaction } from "../../adapter/engine/reactions.mjs";

/**
 * Plays the silent options of a window one after the other, then hands back the ones that still need a question.
 * @param {Actor5e} actor  The creature the window is for.
 * @param {object[]} options  The window's options (adapter/engine/reactions.mjs, `reactionOptions`).
 * @param {{promptKey: string, sourceName: string, what: string, target?: string|null}} window  `target`: the source token (uuid) a use aimed at the source takes
 * @returns {Promise<object[]>}
 */
export async function playSilentReactions(actor, options, { promptKey, sourceName, what, target=null }) {
  for ( const option of options.filter(o => o.silent) ) {
    log(`${actor.name} is ${what}: ${option.name} (no window)`);
    await askReaction(actor, { actor: actor.uuid, prompt: { key: promptKey, data: { attacker: sourceName } }, options: [option], target: option.targetSource ? target : null, auto: true });
  }
  return options.filter(o => !o.silent);
}
