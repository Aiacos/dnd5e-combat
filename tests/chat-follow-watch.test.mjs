import { describe, it, expect } from "vitest";
import { watch } from "../module/scripts/ui/chat-follow.mjs";

/**
 * A chat log reduced to what the watcher reads, and a browser whose size observer only reports, at the next frame, a size that changed or
 * an element observed anew.
 */
function fakeLog() {
  const content = {};
  const listeners = {};
  const observers = [];
  const redraws = [];
  let height = 6801;
  let top = 6222;
  const log = { clientHeight: 579 };
  class ResizeObserver {
    reported = null;
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() { this.reported = null; }
    unobserve() {}
    disconnect() {}
  }
  class MutationObserver {
    constructor(callback) { redraws.push(callback); }
    observe() {}
    disconnect() {}
  }
  Object.defineProperties(log, {
    scrollHeight: { get: () => height },
    scrollTop: { get: () => top, set: value => { top = Math.max(0, Math.min(value, height - log.clientHeight)); } }
  });
  log.ownerDocument = { defaultView: { ResizeObserver, MutationObserver } };
  log.querySelector = () => content;
  log.addEventListener = (type, listener) => { listeners[type] = listener; };
  return {
    log,
    /** The height of the messages; the browser pulls the scroll up when it no longer fits, and says so at the next frame. */
    resize(value) { height = value; top = Math.min(top, height - log.clientHeight); },
    redrawn() { for ( const callback of redraws ) callback(); },
    scrollEvent() { listeners.scroll(); },
    frame() {
      for ( const observer of observers ) {
        if ( observer.reported === height ) continue;
        observer.reported = height;
        observer.callback();
      }
    }
  };
}

describe("chat log watcher (Core#524)", () => {
  it("comes back to the bottom when a re-drawn card shrank then grew back within one frame", () => {
    const page = fakeLog();
    watch(page.log);
    page.frame();
    // The card is replaced; a layout before the frame sees its placeholder, the scroll event reads it, then the card takes its height.
    page.redrawn();
    page.resize(6702);
    page.scrollEvent();
    page.resize(6801);
    page.scrollEvent();
    page.frame();
    expect(page.log.scrollTop).toBe(6222);
  });
});
