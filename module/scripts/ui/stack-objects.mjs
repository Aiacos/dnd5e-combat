/**
 * Setting `stackUnfold` (on by default) — objects the engine does not pilot (a trap, a group: adapter/table/unpiloted-object.mjs) and the
 * mouse, on this client (spec STK-95 to STK-97). In a pile such an object is what a chest is (ui/stack-unfold-things.mjs): under the
 * creatures, never aimed at. It is a token though, so Foundry can have it under the pointer instead of the creature standing on it:
 *  - an aim and the click attack then read that creature (`aimOver`, `neverAimedAt`), or nothing when the object is alone;
 *  - so does Foundry's target key; a rectangle drawn to target leaves the objects out;
 *  - a selection rectangle leaves the locked ones out. Foundry's lock stops the drag of a token, not its selection: unlike every other
 *    placeable, a token's `isInteractable` does not read `locked` (client/canvas/placeables/token.mjs:682), so a locked token is still
 *    hovered, clicked, targeted and taken by a rectangle. A click selects it as before: its Token HUD holds the lock.
 * With the setting off, nothing of this applies (STK-01).
 */

import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { rectangleDrops } from "../core/table/stack-objects.mjs";
import { typingIn } from "../core/support/typing.mjs";
import { route } from "../runtime/router.mjs";
import { tokensAt } from "./menu-stack.mjs";
import { picking, targeting } from "./pointer.mjs";
import { unfoldOn } from "./stack-unfold-on.mjs";

/** An aim that takes a token is open. */
export const aiming = () => !!targeting || !!picking;

/**
 * STK-95: is this token (its document) one nothing aims at — no chip in an aim, no click, no click attack, no target key? THE place for
 * an exception: an object that can be attacked (a destructible trap) answers false here.
 */
export const neverAimedAt = doc => !!doc && unfoldOn() && isUnpilotedObject(doc);

/** The creature Foundry would draw on top under the pointer, objects left out; null with none. */
function creatureUnderPointer() {
  const point = canvas.mousePosition;
  const found = tokensAt({ x: point.x, y: point.y }).filter(t => !neverAimedAt(t.document));
  return found.sort((a, b) => (b.document.elevation - a.document.elevation) || (b.document.sort - a.document.sort))[0] ?? null;
}

/** STK-95: what an open aim is about when Foundry has this token under the pointer; with no aim open, that token. */
export const aimOver = doc => ((aiming() && neverAimedAt(doc)) ? (creatureUnderPointer()?.document ?? null) : doc);

/** STK-96: is this key press Foundry's target key, as this user has bound it, free for the board? */
function isTargetKey(event) {
  if ( event.repeat || event.ctrlKey || event.altKey || event.metaKey || typingIn(event.target) || game.keyboard?.hasFocus ) return false;
  return (game.keybindings.get("core", "target") ?? []).some(b => (b.key === event.code) && !b.modifiers?.length);
}

/**
 * STK-96: the target key with an object under the pointer. Foundry never sees that press (its `ClientKeybindings.#onTarget` takes what it
 * hovers): the creature there is targeted as Foundry would, or nothing. An object already targeted is left to Foundry, which lets it go.
 */
function onKey(event) {
  if ( !canvas?.ready || !canvas.tokens.active || !isTargetKey(event) ) return;
  const hover = canvas.tokens.hover;
  if ( !neverAimedAt(hover?.document) || hover.isTargeted ) return;
  event.stopImmediatePropagation();
  event.preventDefault();
  const creature = creatureUnderPointer();
  creature?.setTarget(!creature.isTargeted, { releaseOthers: !event.shiftKey });
}

/** What was selected and targeted at the press; `drawn`: a rectangle is being drawn. Null between two presses. */
let press = null;

function onDown(event) {
  press = ((event.button === 0) && canvas?.ready && (event.target === canvas.app?.view) && unfoldOn())
    ? { selected: new Set(canvas.tokens.controlled), targets: new Set(game.user.targets), drawn: false } : null;
}

function onMove() {
  if ( press ) press.drawn = canvas.tokens.active && !!canvas.controls.select?.active;
}

/** The rectangle has ended: Foundry selected or targeted what it holds at this same release (heard on the window, before the document). */
function onUp(event) {
  const was = press;
  press = null;
  if ( !was?.drawn || !canvas.ready ) return;
  const locked = token => token.document.locked && isUnpilotedObject(token.document);
  for ( const token of rectangleDrops({ before: was.selected, after: canvas.tokens.controlled, adding: event.shiftKey, locked }) ) token.release();
  const targets = [...game.user.targets];
  const kept = targets.filter(t => was.targets.has(t) || !neverAimedAt(t.document));
  if ( kept.length < targets.length ) canvas.tokens.setTargets(kept.map(t => t.id), { mode: "replace" });
}

export function registerStackObjects() {
  route("ready", () => {
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, { capture: true, passive: true });
    document.addEventListener("pointermove", onMove, { capture: true, passive: true });
    document.addEventListener("pointerup", onUp, { capture: true, passive: true });
  }, { always: true, label: "dynamic stack: objects' listeners not attached" });
}
