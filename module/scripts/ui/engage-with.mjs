/**
 * A click or a menu entry that acts on a creature: `engage` (runtime/engine/actions.mjs), with this client's options. Its one word:
 * ATK-202, when the walk that was to end in the action is cut short by something the player did not ask for (a trap noticed on the way,
 * a trap that goes off, a module that stops the walks), the action is dropped and whoever ordered it is told, on this client only.
 * Every other end of an approach already shows its reason, or is the player's own doing (ATK-202 has the list).
 */
import { MODULE_ID } from "../constants.mjs";
import { engage, INTERRUPTED } from "../runtime/engine/actions.mjs";
import { loc } from "../runtime/shared.mjs";

/** `clicked`: the click attack — the same click again attacks. From an aim or a menu, the action is to be chosen again. */
export async function engageWith(token, target, activity, { clicked=false, ...options }={}) {
  const outcome = await engage(token, target, activity, { fast: game.settings.get(MODULE_ID, "fastAttack"), ...options });
  if ( outcome !== INTERRUPTED ) return;
  ui.notifications.info(clicked ? loc("Deplacement.ArretAttaque") : loc("Deplacement.ArretAction", { name: token.name }));
}
