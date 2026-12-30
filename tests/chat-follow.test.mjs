import { describe, it, expect } from "vitest";
import { afterScroll, BOTTOM_SLACK } from "../module/scripts/core/table/chat-follow.mjs";

/** A 500 px view over 2000 px of messages, at the bottom. */
const atBottom = { pinned: true, top: 1500, height: 2000 };
const event = (top, height=2000, view=500) => ({ top, height, view });

describe("chat log pinned to its bottom (Core#524)", () => {
  it("is released by a move upwards", () => {
    expect(afterScroll(atBottom, event(1300)).pinned).toBe(false);
  });

  it("stays pinned within the slack", () => {
    expect(afterScroll(atBottom, event(1500 - BOTTOM_SLACK + 1)).pinned).toBe(true);
  });

  it("stays pinned when the event of an earlier scroll arrives after a card has grown", () => {
    expect(afterScroll(atBottom, event(1500, 2200)).pinned).toBe(true);
  });

  it("stays pinned through several growths in a row", () => {
    let state = atBottom;
    for ( const height of [2100, 2165, 2300] ) state = afterScroll(state, event(1500, height));
    expect(state.pinned).toBe(true);
  });

  it("stays pinned when a re-drawn card shrank then grew between two events", () => {
    expect(afterScroll(atBottom, event(1350, 2040)).pinned).toBe(true);
  });

  it("is not released by the browser pulling up the log while a card is re-drawn (height unknown then)", () => {
    const redrawn = { ...atBottom, height: -1 };
    expect(afterScroll(redrawn, event(1401, 1901)).pinned).toBe(true);
  });

  it("stays released while the reader reads further up, whatever grows", () => {
    const up = afterScroll(atBottom, event(900));
    expect(afterScroll(up, event(900, 2200)).pinned).toBe(false);
    expect(afterScroll(up, event(1000)).pinned).toBe(false);
  });

  it("pins again once back at the bottom", () => {
    const up = afterScroll(atBottom, event(900));
    expect(afterScroll(up, event(1500)).pinned).toBe(true);
  });

  it("is pinned while the log is too short to scroll", () => {
    expect(afterScroll({ pinned: false, top: 0, height: 500 }, event(0, 500)).pinned).toBe(true);
  });
});
