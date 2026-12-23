/**
 * §39.3 — the answer to « is the click here a neighbour's? » changes under a still mouse: the creature under it dies (the neighbour's
 * cursor appears, the engine's hit chance must go), or is raised, or its corpse is emptied (the engine's click is back, its preview too).
 * The hover is asked again when the actor of the token under the mouse changes, or the actor of the token the click attack strikes
 * there (a living enemy under a hovered corpse: killed by someone else, its hit chance must go) — those only, and nothing is drawn
 * again unless the answer changed (it is part of the hover's key, ui/pointer-mouse.mjs).
 */
import { route } from "../runtime/router.mjs";
import { lastStruck } from "./click-attack.mjs";
import { concerns } from "./click-claim.mjs";
import { lastPointer, onPointerMove } from "./pointer-mouse.mjs";

const WATCHED = ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"];

/** The hover replayed at the same point, once the writes of one change have settled. */
const replay = foundry.utils.debounce(() => {
  const p = lastPointer;
  if ( p ) onPointerMove({ target: p.target, clientX: p.clientX, clientY: p.clientY, buttons: 0, altKey: p.altKey, ctrlKey: p.ctrlKey, shiftKey: p.shiftKey, metaKey: p.metaKey });
}, 120);

/** To register after the mouse (`registerPointer`). */
export function registerClaimWatch() {
  const watched = doc => concerns(doc, canvas.tokens?.hover?.actor) || concerns(doc, lastStruck()?.actor);
  for ( const hook of WATCHED ) route(hook, doc => { if ( watched(doc) ) replay(); }, { label: "hover: a neighbour's claim asked again" });
}
