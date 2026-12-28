/**
 * Setting `stackUnfold` — the small state badge a module gives to an object's chip in the dynamic stack (spec STK-100, STK-101): asked on
 * this client, for this user, and drawn at the lower right of the chip. The engine knows none of these states.
 */

import { MODULE_ID } from "../constants.mjs";
import { chipBadge } from "../core/table/stack-objects.mjs";

const DISC = 0x111111;
const RIM = 0xb9a57a;
/** Drawn this large, then brought to size: a small circle would come out as a polygon. */
const DRAWN_PX = 64;
const IMAGE_SPAN = 0.78;
/** The badge's size and place, in parts of the chip's width and height. */
const SIZE = 0.44;
const AT = Object.freeze({ x: 0.33, y: 0.3 });

/** The badge of a chip's token (its Token) for this user: `{ img, label }`, or null. */
export function badgeOf(token) {
  if ( !token ) return null;
  const found = [];
  // Spec STK-100: `(badges, { token })`, on the client that draws the chip of an object (a trap token…) in the dynamic stack; `token`: its
  // TokenDocument. Push ONE `{ img, label }`: the image of the state shown on the chip, and its name, already translated, written after the
  // token's. Push only what THIS user may know: nothing for a state the GM alone knows on a player's client. Nothing else: the hook fires
  // several times a second while a pile is unfolded.
  Hooks.callAll(`${MODULE_ID}.stackBadge`, found, { token: token.document });
  return chipBadge(found);
}

/** Puts this badge (or none) on a chip, in place of the one it wears. Nothing is drawn before its image is there. */
export function wearBadge(chip, badge) {
  chip.badge?.view.destroy({ children: true });
  chip.badge = null;
  if ( !badge ) return;
  const view = chip.view.addChild(new PIXI.Container());
  view.visible = false;
  chip.badge = { ...badge, view };
  foundry.canvas.loadTexture(badge.img).then(texture => {
    if ( !texture?.valid || view.destroyed ) return;
    view.addChild(new PIXI.Graphics().lineStyle({ width: 3, color: RIM }).beginFill(DISC, 0.92).drawCircle(0, 0, DRAWN_PX / 2).endFill());
    const image = view.addChild(new PIXI.Sprite(texture));
    image.anchor.set(0.5);
    image.scale.set((DRAWN_PX * IMAGE_SPAN) / Math.max(texture.orig.width, texture.orig.height, 1));
    view.visible = true;
  });
}

/** Follows the chip: its size at this instant, and the light it has while another one is picked. */
export function placeBadge(chip, w, h, tint) {
  const view = chip.badge?.view;
  if ( !view ) return;
  view.position.set(w * AT.x, h * AT.y);
  view.scale.set((h * SIZE) / DRAWN_PX);
  for ( const part of view.children ) part.tint = tint;
}
