/**
 * The Flying condition (dnd5e's `flying`, put on by hand in the token HUD or carried by an effect) means « this creature flies ». dnd5e
 * keeps a creature in the air by its Fly Speed or hover only (documents/token.mjs `_isFalling`) and never reads the condition: the
 * creature was marked Falling as soon as it was raised. On a creature without a Fly Speed, the effect that carries the condition now
 * carries one too (adapter/movement/altitude.mjs `flightOfCondition`), as choosing the Fly mode in the token HUD already grants it. Every
 * rule on fliers then holds, dnd5e's and the engine's: Prone, Incapacitated or a Speed of 0 makes it fall unless it hovers. The Speed
 * ends with the effect. Written before the effect is created, on the client that creates it: no second write.
 */

import { MODULE_ID } from "../../constants.mjs";
import { flightOfCondition } from "../../adapter/movement/altitude.mjs";
import { ALTITUDE_SETTING } from "./altitude.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

function onPreCreate(effect) {
  if ( !game.settings.get(MODULE_ID, ALTITUDE_SETTING) ) return;
  const change = flightOfCondition(effect);
  if ( !change ) return;
  effect.updateSource({ "system.changes": [...(effect._source.system?.changes ?? []), change] });
  log(`${effect.parent.name}: ${effect.name}, Fly Speed ${change.value} (it had none)`);
}

export function registerFlyingStatus() {
  route("preCreateActiveEffect", onPreCreate, { label: "Flying condition: Fly Speed not added" });
}
