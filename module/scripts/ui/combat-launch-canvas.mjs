/**
 * « Launch a combat » on the canvas (user's request, 2026-12-18): the GM sees which creatures are in the launch. Each checked creature
 * gets a frame of the token border's shape (the core's `drawBorder`, canvas/borders.mjs:31, like ui/area-aim-frames.mjs): the GM's
 * colour, orange when Surprised, dashed when masked from the players. Hovering a tile hovers its token the native way (`_onHoverIn`,
 * as the combat tracker does); the crosshairs button centres the view on it. Drawn on the GM's client only: no selection, target or
 * ping is sent, and the GM's vision is untouched. A token not drawn (another level) gets no frame. All frames go with the window.
 */

import { route } from "../runtime/router.mjs";

const SURPRISED = 0xf0b43c;
let layer = null;
let drawn = new Map();
let hovered = null;

const placeable = id => canvas?.ready ? (canvas.scene?.tokens.get(id)?.object ?? null) : null;

/**
 * Draws the frames of the creatures now checked in the window, and removes the others.
 * @param {Array<{id: string, surprised?: boolean, masked?: boolean}>} chosen
 */
export function showLaunchFrames(chosen) {
  if ( !canvas?.ready || !game.user.isGM ) return;
  if ( !layer || layer.destroyed ) {
    layer = new PIXI.Container();
    layer.zIndex = canvas.regions.zIndex + 1;
    canvas.interface.addChild(layer);
  }
  layer.removeChildren().forEach(frame => frame.destroy());
  drawn = new Map();
  const color = Number(foundry.utils.Color.from(game.user.color));
  for ( const { id, surprised, masked } of chosen ) {
    const token = placeable(id);
    if ( !token?.shape ) continue;
    const frame = layer.addChild(new (PIXI.smooth?.SmoothGraphics ?? PIXI.Graphics)());
    foundry.canvas.borders.drawBorder(frame, token.shape, { color: surprised ? SURPRISED : color, dashed: !!masked, alignment: 1 });
    frame.position.copyFrom(token.position);
    drawn.set(id, frame);
  }
}

/** Removes every frame and the hover (window closed, combat launched). */
export function clearLaunchFrames() {
  hoverLaunchToken(null);
  if ( layer && !layer.destroyed ) layer.destroy({ children: true });
  layer = null;
  drawn = new Map();
}

/** The tokens framed now, by id (the bench reads it). */
export const launchFramesNow = () => [...drawn.keys()];

/**
 * Hovers a creature's token as the tracker does, or ends the hover (`id` null).
 * @param {string|null} id
 * @param {Event} [event]
 */
export function hoverLaunchToken(id, event) {
  if ( hovered && !hovered.destroyed ) hovered._onHoverOut?.(event ?? new PointerEvent("pointerleave"));
  hovered = null;
  const token = id ? placeable(id) : null;
  if ( !token?.visible || !token._canHover?.(game.user, event) ) return;
  token._onHoverIn(event ?? new PointerEvent("pointerenter"), { hoverOutOthers: true });
  hovered = token;
}

/** Centres the view on a creature's token. */
export function locateLaunchToken(id) {
  const token = placeable(id);
  if ( !token ) return;
  canvas.animatePan({ ...token.center, duration: 250 });
}

export function registerLaunchCanvas() {
  // A framed token moves (its animation too): the frame follows.
  route("refreshToken", token => {
    const frame = drawn.get(token.document?.id);
    if ( frame && !frame.destroyed ) frame.position.copyFrom(token.position);
  }, { always: true, label: "combat launch: frame not following its token" });
  route("canvasTearDown", () => { layer = null; drawn = new Map(); hovered = null; },
    { always: true, label: "combat launch: frames kept across scenes" });
}
