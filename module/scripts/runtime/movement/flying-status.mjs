/**
 * The Flying condition (dnd5e's `flying`, put on by hand in the token HUD or carried by an effect) means « this creature flies ». dnd5e
 * keeps a creature in the air by its Fly Speed or hover only (documents/token.mjs `_isFalling`) and never reads the condition: the
 * creature was marked Falling as soon as it was raised. On a creature that does not fly by itself, the effect that carries the condition
 * now carries a Fly Speed too (adapter/movement/lent-speed.mjs), as choosing the Fly mode in the token HUD already grants one. Every rule
 * on fliers then holds, dnd5e's and the engine's: Prone, Incapacitated or a Speed of 0 makes it fall unless it hovers. The Speed ends
 * with the effect. Written with the effect, on the client that writes it, no second write: an effect created or edited, on a creature
 * or on an item it bears, and an item that arrives with one.
 * The Hovering condition (`hovering`) does the same and sets dnd5e's `hover` too: Prone, Incapacitated or a Speed of 0 does not make the
 * creature fall (owner's decision, 2026-12-23).
 */

import { MODULE_ID } from "../../constants.mjs";
import { flyingConditionWrite } from "../../adapter/movement/lent-speed.mjs";
import { ALTITUDE_SETTING } from "./altitude.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const active = () => game.settings.get(MODULE_ID, ALTITUDE_SETTING);
const tell = (effect, { flyingSpeed, hoverLent }) => log(`${effect.parent.name}: ${effect.name}, lent Fly Speed ${flyingSpeed ?? "none"}${hoverLent ? ", hover" : ""}`);

function onPreCreate(effect) {
  const write = active() && flyingConditionWrite(effect);
  if ( !write ) return;
  effect.updateSource({ "system.changes": write.changes, [`flags.${MODULE_ID}`]: write.flags });
  tell(effect, write.flags);
}

/** The condition added to an effect that exists, or taken out of it; any other edit leaves its changes to who writes them. */
function onPreUpdate(effect, changes) {
  if ( !changes.statuses || !active() ) return;
  const statuses = new Set(changes.statuses);
  if ( ["flying", "hovering"].every(id => statuses.has(id) === effect.statuses.has(id)) ) return;
  const write = flyingConditionWrite(effect, { statuses, changes: changes.system?.changes });
  if ( !write ) return;
  (changes.system ??= {}).changes = write.changes;
  Object.assign((changes.flags ??= {})[MODULE_ID] ??= {}, write.flags);
  tell(effect, write.flags);
}

export function registerFlyingStatus() {
  route("preCreateActiveEffect", onPreCreate, { label: "Flying condition: Fly Speed not added" });
  route("preUpdateActiveEffect", onPreUpdate, { label: "Flying condition: Fly Speed not added to an edited effect" });
  route("preCreateItem", item => { for ( const effect of item.effects ) onPreCreate(effect); }, { label: "Flying condition: Fly Speed not added to an item's effect" });
}
