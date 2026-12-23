/**
 * A neighbour module may claim a left click on the board (§39.3). The engine asks before it handles the press and, since 2026-12-23,
 * while hovering too: what a neighbour's click will take is not previewed as the engine's own (attack cursor, hit chance, path), so
 * that the cursor a player sees is the click they get. The engine names no module; with no listener nothing changes.
 */
import { MODULE_ID } from "../constants.mjs";

/**
 * The plain left press a hover would lead to, for the listeners of the hook: the same fields as the press they already read (target,
 * position, modifier keys), with no DOM event behind — nothing to stop or to prevent.
 */
export function pressOf({ target, clientX, clientY, shiftKey, ctrlKey, altKey, metaKey }) {
  return { target, clientX, clientY, button: 0, buttons: 1, shiftKey: !!shiftKey, ctrlKey: !!ctrlKey, altKey: !!altKey, metaKey: !!metaKey };
}

/**
 * Does a neighbour claim this left press? `hover`: the question is asked for the preview of a mouse move, nothing is clicked.
 * @param {PointerEvent|object} event   The press; with `hover`, the mouse move (the press is derived from it).
 */
export function claimedByNeighbour(event, { hover=false }={}) {
  // §39.3: on this client, for a left press on the board before the engine handles it — and, with `{ hover: true }`, for the press a mouse
  // move would lead to, before the engine previews its own click: `(event, { hover })`. Cancellable: a neighbour module that takes this
  // click (it opens something there), or that shows its own cursor there, returns `false` — the engine then ignores the press entirely
  // (no move, no attack) and previews nothing. While hovering, `event` is a plain object with the fields of a left press (`target`,
  // `clientX`, `clientY`, `button: 0`, the modifier keys): answer it as the press, and take nothing.
  return Hooks.call(`${MODULE_ID}.claimClick`, hover ? pressOf(event) : event, { hover }) === false;
}

/**
 * Does a change to this document concern that actor? The actor itself, one of its items, one of its effects (an item's too) — what
 * can turn a creature into something a neighbour takes the click on (it dies), or back (it is raised, its corpse is emptied).
 */
export function concerns(doc, actor) {
  for ( let d = doc; actor && d; d = d.parent ) if ( d === actor ) return true;
  return false;
}
