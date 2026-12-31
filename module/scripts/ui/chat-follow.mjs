/**
 * Core#524: the chat log follows a message that grows after it was posted. Foundry scrolls to the bottom when a message is posted, not when
 * it is updated, and a card grows then: rolls folded into it (ui/compact.mjs), verdicts (ui/chat.mjs), dnd5e's own updates, dice blocks
 * filled in later, another module's additions. One watcher per chat log covers them all, whoever the author: a log that was at its bottom
 * is put back there when its content or its view changes size, one that was scrolled up is left alone. A ResizeObserver runs between
 * layout and paint (no flicker) and has nothing to say while the log is hidden.
 */
import { afterScroll, BOTTOM_SLACK } from "../core/table/chat-follow.mjs";
import { route } from "../runtime/router.mjs";

/** How long the height change of something the reader unfolds by hand (a roll's detail, a description) is not followed. */
const UNFOLD_MS = 500;

/** `.chat-scroll` → what is known of it. */
const watched = new WeakMap();

function follow(scroll, state) {
  if ( !scroll.clientHeight ) return;   // hidden tab: nothing to measure; shown again, it changes size and comes back here
  if ( state.pinned && (performance.now() >= state.heldUntil) ) scroll.scrollTop = scroll.scrollHeight;
  state.top = scroll.scrollTop;
  state.height = scroll.scrollHeight;
}

function listen(scroll, state) {
  scroll.addEventListener("scroll", () => {
    if ( !scroll.clientHeight ) return;
    Object.assign(state, afterScroll(state, { top: scroll.scrollTop, height: scroll.scrollHeight, view: scroll.clientHeight }));
  }, { passive: true });
  // The wheel says "up" at once, even while cards above take their real height (setting `chatLight`).
  scroll.addEventListener("wheel", event => {
    if ( (event.deltaY < 0) && (scroll.scrollHeight > scroll.clientHeight) ) state.pinned = false;
  }, { passive: true });
  // Capture: the cards' own handlers stop the propagation.
  scroll.addEventListener("click", ({ target }) => {
    const unfolds = target.closest?.(".dnd5e-combat-details")
      || (target.closest?.(".dice-roll, .collapsible") && !target.closest("button, .collapsible-content"));
    if ( unfolds ) state.heldUntil = performance.now() + UNFOLD_MS;
  }, { capture: true });
}

/** Watches one chat log; again if it moved to another browser window (V14 "Detach"), whose observer it then needs. */
export function watch(scroll) {
  const view = scroll?.ownerDocument.defaultView;
  const content = scroll?.querySelector(".chat-log");
  if ( !view || !content ) return;
  let state = watched.get(scroll);
  if ( state?.view === view ) return;
  if ( state ) {
    state.observer.disconnect();
    state.redraws.disconnect();
  } else {
    const away = scroll.clientHeight && ((scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop) >= BOTTOM_SLACK);
    state = { pinned: !away, top: scroll.scrollTop, height: scroll.scrollHeight, heldUntil: 0 };
    watched.set(scroll, state);
    listen(scroll, state);
  }
  state.view = view;
  state.observer = new view.ResizeObserver(() => follow(scroll, state));
  state.observer.observe(scroll);
  state.observer.observe(content);
  // A card drawn again can be shorter for an instant and grow back within the same frame: the browser pulls the scroll up with it, and the
  // size observer, which compares one frame with the next, sees nothing. So after each card drawn, it is observed anew (it then reports after
  // the next layout, whatever the size), and the scroll event of that move is not taken for the reader's.
  state.redraws = new view.MutationObserver(() => {
    state.height = -1;
    state.observer.unobserve(content);
    state.observer.observe(content);
  });
  state.redraws.observe(content, { childList: true });
}

/** The sidebar's log and its popped-out copy. */
function watchLogs() {
  for ( const app of [ui.chat, ui.chat?.popout] ) watch(app?.element?.querySelector?.(".chat-scroll"));
}

export function registerChatFollow() {
  route("ready", watchLogs, { label: "chat log follows" });
  route("renderChatLog", (app, element) => watch(element.querySelector(".chat-scroll")), { label: "chat log follows: log drawn" });
  // Emitted before the card is inserted: also how a log detached since the last message is found again.
  route("dnd5e.renderChatMessage", watchLogs, { label: "chat log follows: card drawn" });
}
