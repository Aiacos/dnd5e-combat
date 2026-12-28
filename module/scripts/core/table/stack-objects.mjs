/**
 * Objects in the dynamic stack (spec STK-90 to STK-98): a trap token, a group… under the creatures standing on it. Pure: no Foundry.
 * An element of a pile is `{ id, elevation, sort, token?, object?, thing? }`: a creature (a token that is no object), an object (a token
 * the engine does not pilot, adapter/table/unpiloted-object.mjs) or a thing (a door, what a neighbour module declares).
 */

import { orderStack, STACK_MIN } from "./menu-stack.mjs";

/** The owner's choices of 2026-12-27, each one switched here and nowhere else. */
export const OBJECT_CHOICES = Object.freeze({
  /** STK-92: an object has a chip outside an aim, whatever its state (a disarmed trap too). False: the pile leaves it out. */
  chip: true,
  /** STK-93: the light of the chip of an object whose token is hidden (the GM alone sees one). 1: drawn as any other. */
  hiddenAlpha: 0.5,
  /** STK-94: may an object be the chip picked as the pile opens? */
  pickedOnOpening: false,
  /** STK-97: does a selection rectangle take a locked object? */
  lockedInRectangle: false
});

const isCreature = item => !!item.token && !item.object;

/**
 * STK-90: the elements of a pile, the lowest first: the objects, whatever their elevation, then the others in the order of the menu's
 * portraits (MNU-101). Empty when it is no pile: no creature there, or a single element.
 */
export function pileOf(elements, choices=OBJECT_CHOICES) {
  const kept = choices.chip ? elements : elements.filter(e => !e.object);
  if ( (kept.length < STACK_MIN) || !kept.some(isCreature) ) return [];
  const ordered = orderStack(kept).reverse();
  return [...ordered.filter(e => e.object), ...ordered.filter(e => !e.object)];
}

/** STK-91: the lowest creature of a pile: where the column stands, and what a height is counted from. */
export const standingOn = items => items.find(isCreature);

/**
 * STK-31, STK-94: the chip picked as the pile opens — the element Foundry has under the pointer, else the top one. For an object, the
 * highest creature instead.
 * @param {object[]} items   lowest first
 * @param {number} hovered   the index of the element Foundry has under the pointer, or -1
 */
export function openingPick(items, hovered, choices=OBJECT_CHOICES) {
  if ( hovered < 0 ) return items.length - 1;
  return (items[hovered].object && !choices.pickedOnOpening) ? items.findLastIndex(isCreature) : hovered;
}

/** STK-100: the badge of a chip among what the modules gave: the first with an image and a label; null with none. */
export function chipBadge(found) {
  const text = value => (typeof value === "string") && !!value.trim();
  const badge = found.find(b => text(b?.img) && text(b.label));
  return badge ? { img: badge.img, label: badge.label } : null;
}

/** STK-93: how much of its light a chip is drawn with. */
export const chipAlpha = ({ object=false, hidden=false }={}, choices=OBJECT_CHOICES) => ((object && hidden) ? choices.hiddenAlpha : 1);

/**
 * STK-97: what a selection rectangle that has just ended must let go of — the locked objects it took. With Shift it adds to a selection:
 * an object selected before it is kept.
 * @template T
 * @param {{ before: Set<T>, after: T[], adding?: boolean, locked: (t: T) => boolean }} drawn   what was selected at the press, what is now
 * @returns {T[]}
 */
export function rectangleDrops({ before, after, adding=false, locked }, choices=OBJECT_CHOICES) {
  const unchanged = (after.length === before.size) && after.every(t => before.has(t));   // cancelled, or nothing taken
  if ( choices.lockedInRectangle || unchanged ) return [];
  return after.filter(t => locked(t) && !(adding && before.has(t)));
}
