/**
 * How far the cursor the board shows now reaches around the pointer, read from the page: the Core's images, those a neighbour
 * sets through the cursor variables, or Foundry's. The geometry is in core/support/badge-position.mjs.
 */
import { cursorReach, parseCursor } from "../core/support/badge-position.mjs";

/** Image address → its size; null while it loads or when it cannot be loaded. */
const sizes = new Map();

/** `onSize` is called when an image not measured yet has been read, so that the caller places its badge again. */
export function boardCursorReach(onSize) {
  const board = document.getElementById("board");
  const cursor = board ? parseCursor(getComputedStyle(board).cursor) : null;
  if ( !cursor ) return cursorReach(null);
  if ( !sizes.has(cursor.url) ) {
    sizes.set(cursor.url, null);
    const image = new Image();
    image.onload = () => {
      sizes.set(cursor.url, { width: image.naturalWidth, height: image.naturalHeight });
      onSize();
    };
    image.src = cursor.url;
  }
  return cursorReach(cursor, sizes.get(cursor.url));
}
