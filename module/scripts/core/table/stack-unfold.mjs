/**
 * Setting `stackUnfold` (on by default) — the dynamic stack: when the pointer rests on several
 * elements lying on one spot, the pile unfolds upwards like a stack of chips seen at an angle, and the chip under the pointer is
 * the one a click is about. A picture only: the real tokens are never moved (ui/stack-unfold.mjs draws copies).
 *
 * This file is the geometry, pure: where each chip rests, which one a point is on, where the pile still holds.
 * Study: tri-demandes/AUDIT-PILE-EVENTAIL-2026-12-25.md (version 2).
 */

/**
 * The first settings, from the owner's test page of 2026-12-25. Times in milliseconds; `step`, `edge`, `lean`, `detach` and `hold`
 * in squares of the grid; `tilt` the height kept by a chip seen at an angle (1: flat); `grow` the size gained per chip going up;
 * `dim` the light the other chips lose while one is picked; `slop` in pixels of the screen.
 */
export const UNFOLD_DEFAULTS = Object.freeze({
  restMs: 350, openMs: 140, closeMs: 280,
  step: 0.45, minStepPx: 28, tilt: 0.62, edge: 0.09, grow: 0.03, lean: 0,
  detach: 0.16, dim: 0.25, hold: 0.2, slop: 4,
  keepTop: true, base: true
});

/** What tells a pile from another: its elements, bottom first. */
export const unfoldKey = ids => ids.join("|");

/**
 * Where each chip rests once the pile is unfolded. The bottom one stays on its own spot, each next one a step higher: the step
 * never gets smaller on screen than `minStepPx`, however far the view is zoomed out. A chip larger than the one under it would
 * cover it: it is raised further, by half of what it has in height over that one, so that the one below always shows a full step
 * of its face (the owner, 2026-12-26). Near the top of the window (`ceiling`, a scene ordinate) the whole column slides down, so
 * that every chip stays reachable.
 * @param {{ id: string, x: number, y: number, w: number, h: number }[]} items  bottom first: real centre and size, scene pixels
 * @param {{ grid: number, zoom?: number, ceiling?: number }} view
 * @param {object} [options]  see UNFOLD_DEFAULTS
 * @returns {{ id: string, x: number, y: number, w: number, h: number }[]}  centre, width and height of each chip's face
 */
export function unfoldSlots(items, { grid, zoom=1, ceiling=-Infinity }, options=UNFOLD_DEFAULTS) {
  const { step, minStepPx, tilt, grow, lean, detach } = { ...UNFOLD_DEFAULTS, ...options };
  const rise = Math.max(step * grid, minStepPx / Math.max(zoom, 1e-6));
  const slots = [];
  let up = 0;
  for ( const [i, item] of items.entries() ) {
    const k = 1 + (i * grow), h = item.h * k * tilt;
    if ( i ) up += rise + Math.max(0, (h - slots[i - 1].h) / 2);
    slots.push({ id: item.id, x: item.x + (i * lean * grid), y: item.y - up, w: item.w * k, h });
  }
  if ( !slots.length ) return slots;
  const top = Math.min(...slots.map(s => s.y - (s.h / 2))) - (detach * grid);
  if ( top < ceiling ) for ( const s of slots ) s.y += ceiling - top;
  return slots;
}

/** Is the point on this chip: its face, and its edge below (`edge`, scene pixels)? `pad` widens it. */
function onChip(slot, point, edge, pad) {
  const rx = (slot.w / 2) + pad, ry = (slot.h / 2) + (edge / 2) + pad;
  if ( !(rx > 0) || !(ry > 0) ) return false;
  const dx = (point.x - slot.x) / rx, dy = (point.y - (slot.y + (edge / 2))) / ry;
  return ((dx * dx) + (dy * dy)) <= 1;
}

/** The chip under a point, the one drawn on top first: its index, or -1. */
export function unfoldPick(slots, point, edge=0) {
  for ( let i = slots.length - 1; i >= 0; i-- ) if ( onChip(slots[i], point, edge, 0) ) return i;
  return -1;
}

/** Does the pile stay open with the pointer here: on a chip, or within `pad` of one? */
export function unfoldHolds(slots, point, { edge=0, pad=0 }={}) {
  return slots.some(slot => onChip(slot, point, edge, pad));
}

/** Has the pointer moved since the pile opened (screen pixels)? */
export const unfoldMoved = (from, to, slop) => !from || !to || (Math.hypot(to.x - from.x, to.y - from.y) > slop);

/**
 * The chip a click is about. Opening the pile moves its top away from under a still pointer: until the pointer moves, the top one
 * stays picked, so that a click given as the pile opens does what it did before (`keepTop`). Off a chip, the last one stays.
 */
export function unfoldChoice({ picked, under, moved, keepTop=true }) {
  return ((moved || !keepTop) && (under >= 0)) ? under : picked;
}
