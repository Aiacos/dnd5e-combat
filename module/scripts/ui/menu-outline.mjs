/**
 * The frame on the scene around what the context menu is about, when it shows portraits (spec MNU-120, MNU-121): the chosen element's,
 * or the pointed portrait's while the pointer or the keyboard is on it. Ours alone, on this client only: Foundry's hover, targets and
 * selection are not touched, so nobody else sees it and nothing else reacts to it.
 */

import { targetOffered } from "./menu-stack.mjs";
import { accentColor } from "./timers.mjs";

let layer = null;
let chosen = null;    // what the menu is about
let pointed = null;   // the portrait under the pointer or the keyboard, or null
let muted = false;    // dynamic stack (ui/stack-unfold.mjs): a pile is unfolded, its picked chip shows what the menu is about

/** How often a declared element is asked for again: its module's hook costs more than a look at a token. */
const DECLARED_CHECK_MS = 500;

/** The frame of a declared element: the `bounds` its module gave, while it still declares it. */
function declaredFrame(target) {
  const { x, y, width, height } = target.declared.bounds ?? {};
  if ( ![x, y, width, height].every(Number.isFinite) ) return null;
  const now = Date.now();
  if ( !(now - (target.checkedAt ?? 0) < DECLARED_CHECK_MS) ) {
    target.checkedAt = now;
    target.offered = targetOffered(target);
  }
  target.shape ??= new PIXI.Rectangle(0, 0, width, height);
  return target.offered ? { shape: target.shape, x, y, key: target.id } : null;
}

/** What to frame: `{ shape, x, y, key }` of a token or of a door's icon, or null when this user does not see it any more. */
function frameOf(target) {
  if ( target?.kind === "declared" ) return declaredFrame(target);
  if ( !target || !targetOffered(target) ) return null;
  const object = (target.kind === "door") ? target.wall.doorControl : target.document.object;
  const shape = (target.kind === "door") ? object.hitArea : object.shape;
  return shape ? { shape, x: object.position.x, y: object.position.y, key: target.document.uuid } : null;
}

/** Each frame while the menu is open: the frame follows a token that moves and goes with one that hides. */
function tick() {
  if ( !layer || layer.destroyed ) return clearMenuOutline();
  const graphics = layer.children[0];
  const frame = muted ? null : frameOf(pointed ?? chosen);
  graphics.visible = !!frame;
  if ( !frame ) return;
  graphics.position.set(frame.x, frame.y);
  if ( (graphics.dasKey === frame.key) && (graphics.dasShape === frame.shape) ) return;
  graphics.dasKey = frame.key;
  graphics.dasShape = frame.shape;
  foundry.canvas.borders.drawBorder(graphics, frame.shape, { color: layer.dasColor, alignment: 1 });
}

/** The menu is about `target`: frames it. */
export function outlineTarget(target) {
  chosen = target;
  pointed = null;
  if ( !canvas?.ready || !canvas.interface ) return;
  if ( !layer || layer.destroyed || (layer.parent !== canvas.interface) ) {
    clearMenuOutline();
    chosen = target;
    layer = canvas.interface.addChild(new PIXI.Container());
    layer.eventMode = "none";
    layer.zIndex = (canvas.controls?.zIndex ?? 1000) + 1;   // over the doors' icons
    layer.dasColor = accentColor();
    layer.addChild(new PIXI.Graphics());
    canvas.app.ticker.add(tick);
  }
  tick();
}

/** The pointer or the keyboard is on the portrait of `target`, or on none (null). */
export function outlinePointed(target) {
  if ( !layer ) return;
  pointed = target;
  tick();
}

/**
 * Dynamic stack: no frame is drawn while a pile is unfolded (the owner, 2026-12-25) — the real tokens are not drawn then, and the
 * ring of the picked chip says what the menu or the aim is about. The frame comes back as it was when the pile folds.
 */
export function muteMenuOutline(value) {
  muted = !!value;
  if ( layer && !layer.destroyed ) tick();
}

/** The menu closed. */
export function clearMenuOutline() {
  chosen = pointed = null;
  if ( !layer ) return;
  canvas?.app?.ticker?.remove(tick);
  if ( !layer.destroyed ) layer.destroy({ children: true });
  layer = null;
}

/** What is framed now, for the bench: `{ about, color }`, or null. */
export function menuOutlineNow() {
  const graphics = (layer && !layer.destroyed) ? layer.children[0] : null;
  return graphics?.visible ? { about: graphics.dasKey, color: layer.dasColor, x: graphics.x, y: graphics.y } : null;
}
