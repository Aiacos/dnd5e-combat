/**
 * Setting `stackUnfold` (on by default) — what the dynamic stack draws on this client. The logic (when it opens, which chip
 * is picked, what a press does) is ui/stack-unfold.mjs; the geometry is core/table/stack-unfold.mjs.
 *
 * Copies of the tokens' images in `canvas.interface`, over the board. A token drawn with Foundry's dynamic ring is copied with its
 * ring: a second mesh drawn by Foundry's own ring shader, which reads the ring of the same token (colours and effects included).
 * While the pile is unfolded the real tokens of the pile are not drawn on this client (`veil`): their image, name, bars and border
 * would show under the chips. Nothing else of them changes — not their visibility, not their place, not their document.
 *
 * An element of the pile is `{ id, token }`, or `{ id, thing, from }` for what a neighbour module declares there (a chest, a trap:
 * ui/stack-unfold-things.mjs), drawn as a disc with its image or icon; what lies on the board under such a chip stays drawn. A thing that
 * is a token (`thing.body`, STK-99) is drawn as that token, which is veiled too. An object's chip wears its state badge (ui/stack-badge.mjs).
 */

import { chipAlpha } from "../core/table/stack-objects.mjs";
import { UNFOLD_DEFAULTS as U } from "../core/table/stack-unfold.mjs";
import { shownName } from "../runtime/table/shown-name.mjs";
import { badgeOf, placeBadge, wearBadge } from "./stack-badge.mjs";
import { THING_RING, thingFace } from "./stack-unfold-things.mjs";

const EDGE_STEPS = 3;
const EDGE_TINT = 0x26221e;
/** The light the other chips keep while one is picked. */
const DIMMED = Math.round(255 * (1 - U.dim)) * 0x010101;
/** What a primary mesh tells the shader about roofs and levels: none of it applies to a chip. */
const UNOCCLUDED = { unoccludedAlpha: 1, occludedAlpha: 1, occlusionElevation: 0, fadeOcclusion: 0, radialOcclusion: 0, visionOcclusion: 0,
  surfaceOcclusion: 0 };

const lerp = (a, b, t) => a + ((b - a) * t);

let RingMesh = null;
/**
 * The mesh of a chip whose token has a dynamic ring. Foundry's ring shader (core, rendering/shaders/samplers/primary/token-ring.mjs)
 * reads the ring from `mesh.object.ring` and the occlusion figures from the mesh's batch data; a primary mesh may only live in the
 * primary group, so this plain mesh gives the shader both. Built on first use: `foundry` does not exist when the tests load this file.
 */
function ringMesh() {
  return RingMesh ??= class extends foundry.canvas.containers.SpriteMesh {
    _updateBatchData() {
      super._updateBatchData();
      Object.assign(this._batchData, UNOCCLUDED);
    }
  };
}

/** The Token an element of a pile is drawn as; null for what is no token. */
export const bodyOf = ({ token=null, thing=null }) => token ?? thing?.body ?? null;
/** The Token whose state a chip shows (STK-100): an object's, or the one a declared thing is; never a creature's. */
const badged = item => ((item.object || item.thing) ? bodyOf(item) : null);

/** A copy of a token's image as the board shows it, ring included; a plain disc when the image is not loaded. */
function faceOf(token, tint=0xffffff) {
  const mesh = token.mesh;
  const texture = (mesh?.texture?.valid === true) ? mesh.texture : token.texture;
  if ( texture?.valid !== true ) {
    const disc = new PIXI.Graphics().beginFill(0x9a9a9a).drawCircle(0, 0, 0.5).endFill();
    disc.tint = tint;
    return disc;
  }
  let face;
  if ( token.hasDynamicRing && mesh?.shader ) {
    face = new (ringMesh())(texture, mesh.shader.constructor);
    Object.assign(face, { object: token, paddingX: mesh.paddingX, paddingY: mesh.paddingY });
  }
  else face = new PIXI.Sprite(texture);
  face.anchor.set(0.5);
  face.tint = tint;
  // The image as the token shows it: larger than its square, mirrored.
  face.dasFit = mesh ? { x: mesh.scale.x / token.w, y: mesh.scale.y / token.h } : { x: 1 / texture.orig.width, y: 1 / texture.orig.height };
  return face;
}

/**
 * The colour of the picked chip's ring: the one Foundry gives the border of that token on the board (the core's
 * `Token#_getBorderColor`, canvas/placeables/token.mjs:1682 — in hand, or by disposition: red for a hostile one).
 */
const ringColor = token => token._getBorderColor?.() ?? token.getDispositionColor();

/**
 * One chip: its edge (dark copies below the face), its face, and the ring of the picked one. A faded chip (STK-93: a hidden trap, for the GM)
 * has no edge, which would show through its face.
 */
function chipOf(item, slot) {
  const { token=null, thing=null, object=false, from: start=null } = item, body = bodyOf(item);
  const make = (tint, plain) => (body ? faceOf(body, tint) : thingFace(thing, tint, plain));
  const view = new PIXI.Container();
  const alpha = chipAlpha({ object, hidden: token?.document.hidden });
  const edges = Array.from({ length: (alpha < 1) ? 0 : EDGE_STEPS }, () => view.addChild(make(EDGE_TINT, true)));
  const face = view.addChild(make());
  face.alpha = alpha;
  const ring = view.addChild(new PIXI.Graphics());
  ring.visible = false;
  // The copy starts from where the token's image is drawn: a flying creature's is already lifted by a neighbour module.
  const from = start ?? { x: body.mesh?.x ?? body.center.x, y: body.mesh?.y ?? body.center.y, w: body.w, h: body.h };
  const chip = { token, thing, badged: badged(item), badge: null, slot, view, edges, face, ring, from, out: 0 };
  wearBadge(chip, badgeOf(chip.badged));
  return chip;
}

/** STK-101: asks the state of each chip again; true when one changed. */
export function refreshBadges(pile) {
  let changed = false;
  for ( const chip of pile.chips ) {
    const badge = badgeOf(chip.badged);
    if ( (badge?.img === chip.badge?.img) && (badge?.label === chip.badge?.label) ) continue;
    wearBadge(chip, badge);
    changed = true;
  }
  return changed;
}

/**
 * Stops drawing the real tokens of a pile on this client: the image, and what the token carries (name, bars, border, effects, marks).
 * Returns what draws them again. Only `renderable` of those parts is touched: Foundry reads the token's own `visible` and
 * `renderable` to decide what the mouse may point at, and those stay as they are.
 */
function veil(tokens) {
  const hidden = [];
  for ( const token of tokens ) for ( const part of [token.mesh, ...token.children] ) {
    if ( !part || (part.renderable === false) ) continue;
    part.renderable = false;
    hidden.push(part);
  }
  return () => { for ( const part of hidden ) if ( !part.destroyed ) part.renderable = true; };
}

/** Draws the pile: its layer over the board, a shadow where it stands, one chip per element (bottom first), the picked one's name. */
export function buildView(items, slots) {
  const layer = canvas.interface.addChild(new PIXI.Container());
  layer.eventMode = "none";
  layer.zIndex = (canvas.controls?.zIndex ?? 1000) + 2;   // over the tokens' names and bars, the doors' icons and the menu's frame
  canvas.interface.sortChildren();
  const base = layer.addChild(new PIXI.Graphics());
  if ( U.base ) base.beginFill(0x000000, 0.45).drawEllipse(slots[0].x, slots[0].y + (U.edge * canvas.grid.size), slots[0].w * 0.56, (bodyOf(items[0])?.h ?? canvas.grid.size) * 0.56).endFill();
  const chips = items.map((item, i) => chipOf(item, slots[i]));
  for ( const chip of chips ) layer.addChild(chip.view);
  const label = layer.addChild(new foundry.canvas.containers.PreciseText("", foundry.canvas.containers.PreciseText.getTextStyle(
    { fill: 0xffffff, stroke: 0x000000, strokeThickness: 4, fontSize: Math.max(16, canvas.grid.size / 5), align: "left" })));
  label.anchor.set(0, 0.5);
  return { layer, slots, chips, base, label, unveil: veil(items.map(bodyOf).filter(Boolean)) };
}

/** Removes the pile's drawing and draws the real tokens again. */
export function destroyView(pile) {
  pile.unveil();
  if ( !pile.layer.destroyed ) pile.layer.destroy({ children: true });
}

/** Sizes one face (a sprite or a mesh, or the disc drawn on a unit circle). */
function size(face, w, h) {
  face.scale.set(w * (face.dasFit?.x ?? 1), h * (face.dasFit?.y ?? 1));
}

/** Puts every chip where the opening (0 to 1) has it, the picked one out of the column. */
export function placeView(pile, dt) {
  const grid = canvas.grid.size;
  const t = 1 - ((1 - pile.progress) ** 3);
  pile.base.alpha = t;
  for ( const [i, chip] of pile.chips.entries() ) {
    const picked = pile.inside && (i === pile.picked);
    chip.out = Math.clamp(chip.out + ((picked ? dt : -dt) * 1.5), 0, 1);
    const { slot, from } = chip;
    const w = lerp(from.w, slot.w, t), h = lerp(from.h, slot.h, t);
    chip.view.position.set(lerp(from.x, slot.x, t) + (chip.out * U.detach * grid * t), lerp(from.y, slot.y, t));
    size(chip.face, w, h);
    chip.face.tint = (pile.inside && !picked) ? DIMMED : 0xffffff;
    placeBadge(chip, w, h, chip.face.tint);
    for ( const [k, edge] of chip.edges.entries() ) {
      size(edge, w, h);
      edge.y = U.edge * grid * t * ((EDGE_STEPS - k) / EDGE_STEPS);
    }
    chip.ring.visible = picked;
    if ( picked ) chip.ring.clear().lineStyle({ width: Math.max(2, grid / 32), color: chip.token ? ringColor(chip.token) : THING_RING }).drawEllipse(0, 0, (w / 2) + 2, (h / 2) + 2);
  }
  const chip = pile.inside ? pile.chips[pile.picked] : null;
  pile.label.visible = !!chip && (t > 0.6);
  if ( chip ) pile.label.position.set(chip.view.x + (chip.slot.w / 2) + (grid * 0.12), chip.view.y);
}

/** The name on the picked chip, how much higher than the lowest creature of the pile its creature is, and its state (`badge`, STK-100). */
export function labelOf(item, bottom, badge=null) {
  const text = nameOf(item, bottom);
  return badge ? `${text} — ${badge.label}` : text;
}

function nameOf({ token, thing }, bottom) {
  if ( !token ) return thing.name;
  const up = (token.document.elevation ?? 0) - (bottom.document.elevation ?? 0);
  const name = shownName(token);
  return up ? `${name}  ${up > 0 ? "+" : "−"}${Math.abs(up)} ${canvas.scene.grid.units ?? ""}`.trimEnd() : name;
}
