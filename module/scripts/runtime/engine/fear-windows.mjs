/**
 * Heroes of Faerun F8, lot B1 (Cult of the Dragon Initiate, Inspired by Fear): the moment « I frightened a creature » — an effect that
 * carries the Frightened condition has just been placed on a creature, and the creature that is the origin of the effect (the effect comes
 * from one of its items or activities) is the source of that fear. It gets a reaction window (a choice, nothing is automatic) with the
 * frightened creature as the source. Active GM.
 */
import { originItemOf } from "../../adapter/engine/facts.mjs";
import { fireTargetWindow } from "./reactions.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

const tokenOf = actor => actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/** @param {ActiveEffect} effect  An effect just created. */
async function windowFrightens(effect) {
  const frightened = effect.parent;
  if ( (frightened?.documentName !== "Actor") || effect.disabled || !effect.statuses?.has("frightened") ) return;
  const source = originItemOf(effect)?.actor ?? null;
  const sourceToken = tokenOf(source);
  const token = tokenOf(frightened);
  if ( !source || !sourceToken || !token || (source === frightened) ) return;
  log(`${source.name} frightened ${frightened.name}`);
  fireTargetWindow("frightens", [sourceToken.uuid], token.uuid, token.name, { promptKey: "ReactionEffraye", what: "frightening a creature" });
}

export function registerFearWindows() {
  route("createActiveEffect", effect => (effect.statuses?.size ? windowFrightens(effect) : null),
    { executor: true, label: "\"I frightened a creature\" window not opened" });
}
