/**
 * Setting `stackUnfold` (on by default) — what is no token in the dynamic stack. A door whose icon lies on a creature;
 * a chest, a pile of objects, a trap, a lever… that a neighbour module declares under the pointer for the context menu's portraits
 * (hook `pointTargets`, ui/menu-declared.mjs, spec MNU-130). Each one gets a chip under the creatures standing on it. The engine
 * names none of the neighbours' elements.
 *
 * Read as the menu reads them (ui/menu-stack.mjs): only what this user may point at with the token in hand, and only what has a
 * menu. A chip is a picture: a press on it reads the scene again, and opens the menu of what is still there.
 */

import { clickDoor } from "../adapter/movement/door-click.mjs";
import { hoveredDoor } from "./menu-entries-place.mjs";
import { declaredAt, declaredEntries, declaredToken } from "./menu-declared.mjs";
import { doorsAt, portraitOf } from "./menu-stack.mjs";
import { doorTarget, entriesOf } from "./menu-target.mjs";
import { actingToken } from "./pointer.mjs";

/** The chip of a thing: a dark disc, its image or its icon on it. Sizes on a face one unit wide. */
const DISC = 0x2b2620;
const RIM = 0xb9a57a;
/** The disc is drawn this large, then brought back to one unit: a circle drawn half a pixel wide would come out as a polygon. */
const DISC_PX = 128;
const IMAGE_SPAN = 0.7;
const GLYPH_PX = 96;
const GLYPH_SPAN = 0.5;
/** The ring of a picked thing: it has no border on the board to take its colour from. */
export const THING_RING = 0xffffff;

/** No menu opens on the scene for this user: a player with no token in hand, the GM with several selected (MNU-70). */
const handless = me => !me && (!game.user.isGM || !!canvas.tokens.controlled.length);

/**
 * The doors and the declared elements under a point of the scene, as chips, in the order of the menu's portraits (the doors first):
 * `{ id, name, img | icon, elevation, point, door?, body? }` (`body`: the Token it is, whose image the chip wears, STK-99). Empty when no menu would open there for this user. A declared element that is
 * only an area around the point (`area`: a trap's zone of effect, away from its trigger) has no chip: it would give a pile to every
 * creature standing in it (the owner, 2026-12-26). The menu's portraits keep it.
 * @param {{ x: number, y: number }} point
 */
export function thingsAt(point) {
  const me = actingToken();
  if ( handless(me) ) return [];
  const doors = doorsAt(point).map(wall => doorTarget(wall, me)).filter(target => entriesOf(target).length)
    .map(target => ({ id: target.document.uuid, door: true, point, ...portraitOf(target) }));
  const declared = declaredAt(point, me).filter(target => !target.declared.area && declaredEntries(target).length)
    .map(target => ({ id: target.id, elevation: target.declared.elevation, point: target.point, body: declaredToken(target), ...portraitOf(target) }));
  return [...doors, ...declared];
}

/** STK-98: are all these things of a pile (read at one point) still there for this user? A chip never outlives what justifies it. */
export function thingsStand(things) {
  if ( !things.length ) return true;
  const { point } = things[0], me = actingToken();
  if ( handless(me) ) return false;
  const there = new Map([...doorsAt(point).map(wall => [wall.document.uuid, null]), ...declaredAt(point, me).filter(t => !t.declared.area).map(t => [t.id, declaredToken(t)])]);
  return things.every(thing => there.has(thing.id) && (there.get(thing.id) === (thing.body ?? null)));
}

/** The menu target of a chip's thing as the scene has it now, for the token in hand now; null when it is no longer there. */
export function thingTarget(thing) {
  const me = actingToken();
  if ( handless(me) ) return null;
  if ( thing.door ) {
    const wall = doorsAt(thing.point).find(door => door.document.uuid === thing.id);
    return wall ? doorTarget(wall, me) : null;
  }
  return declaredAt(thing.point, me).find(target => target.id === thing.id) ?? null;
}

/**
 * Is this chip's thing the very door Foundry has under the pointer? A press on its icon then stays what it was without the pile: the
 * engine's or Foundry's own click on a door.
 */
export const thingHovered = thing => !!thing?.door && (hoveredDoor()?.document.uuid === thing.id);

/**
 * The entry a left click on a thing's chip runs at once, or null (that click then opens its menu): the one marked `primary` — a
 * door's « Open » or « Close » (ui/menu-entries-place.mjs), what its module marks so for a declared element. The GM with no token in
 * hand has nobody to send to a door (#470: its menu has no « Open »): that click is then the core's own click on the door's icon — it
 * swings the door, or tries the handle of a locked one.
 */
export function thingPrimary(target) {
  const marked = entriesOf(target).find(entry => entry.primary === true);
  if ( marked ) return marked;
  return ((target.kind === "door") && !target.token && game.user.isGM) ? { run: () => clickDoor(target.wall) } : null;
}

/** The door Foundry has under the pointer, as a chip's id; null with none. */
export const hoveredDoorId = () => hoveredDoor()?.document.uuid ?? null;

/**
 * The character Font Awesome draws for these classes (`fa-solid fa-box-open`), read from the page's own stylesheet: the first quoted
 * string of the icon's `content` (Font Awesome writes `"<character>" / ""`, the second string being its spoken text).
 */
function glyphOf(icon) {
  const probe = document.createElement("i");
  probe.className = icon;
  probe.style.cssText = "position: absolute; visibility: hidden;";
  document.body.append(probe);
  try { return /^["']([^"']+)["']/.exec(getComputedStyle(probe, "::before").content)?.[1] ?? ""; }
  finally { probe.remove(); }
}

/** Puts an image on a face, fitted in its disc. */
function fit(face, texture) {
  const sprite = face.addChild(new PIXI.Sprite(texture));
  sprite.anchor.set(0.5);
  sprite.scale.set(IMAGE_SPAN / Math.max(texture.orig.width, texture.orig.height, 1));
  sprite.tint = face.dasTint;
}

/**
 * The face of a thing's chip. `plain`: the disc alone, for the chip's edge. An image not loaded yet comes when it is.
 * @param {{ img?: string, icon?: string }} thing
 * @param {number} [tint]
 */
export function thingFace(thing, tint=0xffffff, plain=false) {
  const face = new PIXI.Container();
  face.dasTint = tint;
  const disc = face.addChild(new PIXI.Graphics().beginFill(DISC).lineStyle({ width: DISC_PX * 0.03, color: RIM }).drawCircle(0, 0, DISC_PX / 2).endFill());
  disc.scale.set(1 / DISC_PX);
  // One tint for the whole face, as a token's sprite has: the light the other chips lose while one is picked.
  Object.defineProperty(face, "tint", { set(value) { face.dasTint = value; for ( const child of face.children ) child.tint = value; } });
  face.tint = tint;
  if ( plain ) return face;
  if ( thing.img ) {
    const texture = foundry.canvas.getTexture(thing.img);
    if ( texture?.valid ) fit(face, texture);
    else foundry.canvas.loadTexture(thing.img).then(loaded => { if ( loaded?.valid && !face.destroyed ) fit(face, loaded); });
    return face;
  }
  const glyph = face.addChild(new PIXI.Text(glyphOf(thing.icon), { fontFamily: ["Font Awesome 6 Pro", "Font Awesome 6 Free", "FontAwesome"],
    fontWeight: "900", fontSize: GLYPH_PX, fill: 0xffffff }));
  glyph.anchor.set(0.5);
  glyph.scale.set(GLYPH_SPAN / GLYPH_PX);
  glyph.tint = tint;
  return face;
}
