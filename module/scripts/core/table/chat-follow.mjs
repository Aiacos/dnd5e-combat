/**
 * Core#524: is a chat log still pinned to its bottom? Pure: the interface (ui/chat-follow.mjs) reads the DOM.
 */

/** Closer than this to the bottom is "at the bottom": Foundry's own `ChatLog.#SCROLL_THRESHOLD`. */
export const BOTTOM_SLACK = 20;

/**
 * The state after a scroll event. A card that grows under a pinned view leaves it far from the bottom without the reader having moved,
 * and the scroll event of the previous move may only arrive after that growth: only a move upwards over unchanged content releases the log.
 * A `height` of -1 in `last` says the content was just re-drawn: whatever the move, it cannot be told apart from the browser's own.
 * @param {{pinned: boolean, top: number, height: number}} last   As left by the previous scroll event or resize.
 * @param {{top: number, height: number, view: number}} now       scrollTop, scrollHeight and clientHeight.
 * @returns {{pinned: boolean, top: number, height: number}}
 */
export function afterScroll(last, { top, height, view }) {
  let { pinned } = last;
  if ( (height - view - top) < BOTTOM_SLACK ) pinned = true;
  else if ( (top < last.top) && (height === last.height) ) pinned = false;
  return { pinned, top, height };
}
