/**
 * Where the badge at the pointer goes (ui/hitchance.mjs): pure geometry, so that it never lies under the cursor image (§878).
 *
 * A cursor image reaches, around the pointer (its hotspot): the hotspot to the left and up, the rest of the image to the right
 * and down. The badge is kept clear of it vertically — below, else above the window's bottom edge — which leaves its
 * horizontal place free: right of the pointer, on the other side near the right edge.
 */

/** Distance to the pointer on each axis when the cursor is small or has no image. */
export const BADGE_OFFSET = 18;
const GAP = 4;       // between the cursor image and the badge
const MARGIN = 4;    // between the badge and the window's edge
/** A browser draws no cursor image larger than this: it falls back to the keyword. */
const CURSOR_MAX = 128;

/** A computed `cursor` value (`url("…") x y, keyword`) → the first image and its hotspot; null for a keyword alone. */
export function parseCursor(value) {
  const match = /^url\((["']?)(.*?)\1\)(?:\s+([\d.]+)\s+([\d.]+))?/.exec(String(value ?? "").trim());
  return match ? { url: match[2], x: Number(match[3] ?? 0), y: Number(match[4] ?? 0) } : null;
}

/** How far the cursor image goes on each side of the pointer; all zero without an image the browser draws. */
export function cursorReach(cursor, size) {
  const drawn = !!cursor && (size?.width > 0) && (size?.height > 0) && (size.width <= CURSOR_MAX) && (size.height <= CURSOR_MAX);
  if ( !drawn ) return { left: 0, top: 0, right: 0, bottom: 0 };
  return { left: cursor.x, top: cursor.y, right: size.width - cursor.x, bottom: size.height - cursor.y };
}

/**
 * The badge's top-left corner, in window pixels.
 * @param {{x: number, y: number}} pointer
 * @param {{width: number, height: number}} badge
 * @param {{width: number, height: number}} viewport
 * @param {{left: number, top: number, right: number, bottom: number}} reach  cursorReach()
 */
export function badgePosition(pointer, badge, viewport, reach) {
  const clear = side => Math.max(BADGE_OFFSET, reach[side] + GAP);
  const fitX = left => Math.max(MARGIN, Math.min(left, viewport.width - badge.width - MARGIN));
  const fitY = top => Math.max(MARGIN, Math.min(top, viewport.height - badge.height - MARGIN));
  const rightwards = pointer.x + BADGE_OFFSET;
  const left = fitX((rightwards + badge.width <= viewport.width - MARGIN) ? rightwards : pointer.x - BADGE_OFFSET - badge.width);
  const below = pointer.y + clear("bottom");
  if ( below + badge.height <= viewport.height - MARGIN ) return { left, top: below };
  const above = pointer.y - clear("top") - badge.height;
  if ( above >= MARGIN ) return { left, top: above };
  // Neither above nor below (a very low window): beside the cursor.
  const beside = pointer.x + clear("right");
  const side = (beside + badge.width <= viewport.width - MARGIN) ? beside : pointer.x - clear("left") - badge.width;
  return { left: fitX(side), top: fitY(pointer.y - Math.round(badge.height / 2)) };
}
