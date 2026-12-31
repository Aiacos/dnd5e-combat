/** The badge at the pointer never lies under the cursor image (core/support/badge-position.mjs). */
import { test } from "vitest";
import assert from "node:assert/strict";
import { BADGE_OFFSET, badgePosition, cursorReach, parseCursor } from "../module/scripts/core/support/badge-position.mjs";
import { CURSOR_KINDS } from "../module/scripts/ui/cursor-kinds.mjs";

const VIEW = { width: 1600, height: 900 };
const BADGES = { percent: { width: 110, height: 72 }, long: { width: 280, height: 150 } };
/** The pointer in the middle, on each edge and in each corner of the window. */
const PLACES = {
  "the middle": [800, 450], "the right edge": [1598, 450], "the bottom edge": [800, 898], "the left edge": [1, 450], "the top edge": [800, 1],
  "the bottom right corner": [1598, 898], "the top right corner": [1598, 1], "the bottom left corner": [1, 898], "the top left corner": [1, 1]
};
/** The Core's own images, 32 px: what shows without any neighbour. */
const OWN = CURSOR_KINDS.map(k => ({ label: `the Core's ${k.kind}`, size: 32, x: k.hotspot[0], y: k.hotspot[1] }));
/** Images a neighbour or an icon pack sets through the cursor variables: size, hotspot. */
const REPLACED = [
  { label: "40 px, hotspot 1,0", size: 40, x: 1, y: 0 },
  { label: "40 px, hotspot 2,1", size: 40, x: 2, y: 1 },
  { label: "40 px, hotspot 9,10", size: 40, x: 9, y: 10 },
  { label: "40 px, hotspot 20,20", size: 40, x: 20, y: 20 },
  { label: "128 px, hotspot 0,0", size: 128, x: 0, y: 0 },
  { label: "128 px, hotspot 127,127", size: 128, x: 127, y: 127 }
];

const rectangle = (x, y, cursor) => ({ left: x - cursor.x, top: y - cursor.y, right: x - cursor.x + cursor.size, bottom: y - cursor.y + cursor.size });
const place = ([x, y], badge, cursor, view=VIEW) => {
  const reach = cursorReach(cursor, { width: cursor.size, height: cursor.size });
  const at = badgePosition({ x, y }, badge, view, reach);
  return { left: at.left, top: at.top, right: at.left + badge.width, bottom: at.top + badge.height };
};
const overlaps = (a, b) => (a.left < b.right) && (b.left < a.right) && (a.top < b.bottom) && (b.top < a.bottom);
const inside = (r, view) => (r.left >= 0) && (r.top >= 0) && (r.right <= view.width) && (r.bottom <= view.height);

for ( const cursor of [...OWN, ...REPLACED] ) {
  test(`${cursor.label}: the badge stays clear of the cursor and inside the window`, () => {
    for ( const [where, [x, y]] of Object.entries(PLACES) ) {
      for ( const [name, badge] of Object.entries(BADGES) ) {
        const at = place([x, y], badge, cursor);
        assert.ok(!overlaps(at, rectangle(x, y, cursor)), `${name} badge under the cursor at ${where}: ${JSON.stringify(at)}`);
        assert.ok(inside(at, VIEW), `${name} badge outside the window at ${where}: ${JSON.stringify(at)}`);
      }
    }
  });
}

test("with the small former cursors the badge stays close to the pointer", () => {
  for ( const cursor of OWN ) {
    const at = place([800, 450], BADGES.percent, cursor);
    assert.equal(at.left - 800, BADGE_OFFSET);
    assert.ok((at.top - 450 >= BADGE_OFFSET) && (at.top - 450 <= 34), `${cursor.label}: ${at.top - 450} px below the pointer`);
  }
});

test("near the right edge the badge goes left of the pointer, near the bottom edge above it", () => {
  const cursor = { size: 40, x: 1, y: 0 };
  assert.equal(place([1590, 450], BADGES.percent, cursor).right, 1590 - BADGE_OFFSET);
  assert.equal(place([800, 890], BADGES.percent, cursor).bottom, 890 - BADGE_OFFSET);
});

test("a window too low for the badge above or below: it goes beside the cursor", () => {
  const low = { width: 1600, height: 200 };
  const cursor = { size: 40, x: 1, y: 0 };
  for ( const x of [800, 1590] ) {
    const at = place([x, 100], BADGES.long, cursor, low);
    assert.ok(!overlaps(at, rectangle(x, 100, cursor)) && inside(at, low), JSON.stringify(at));
  }
});

test("a keyword cursor, or an image the browser does not draw, keeps the plain offset", () => {
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  assert.deepEqual(cursorReach(null), none);
  assert.deepEqual(cursorReach({ x: 1, y: 1 }, null), none);
  assert.deepEqual(cursorReach({ x: 1, y: 1 }, { width: 0, height: 0 }), none);
  assert.deepEqual(cursorReach({ x: 1, y: 1 }, { width: 200, height: 200 }), none);
  assert.deepEqual(badgePosition({ x: 100, y: 100 }, BADGES.percent, VIEW, none), { left: 118, top: 118 });
});

test("the computed cursor value gives the first image and its hotspot", () => {
  assert.deepEqual(parseCursor('url("http://host/a/melee.png") 1 0, crosshair'), { url: "http://host/a/melee.png", x: 1, y: 0 });
  assert.deepEqual(parseCursor('url("data:image/svg+xml,%3Csvg%3E"), auto'), { url: "data:image/svg+xml,%3Csvg%3E", x: 0, y: 0 });
  assert.equal(parseCursor("crosshair"), null);
  assert.equal(parseCursor("default"), null);
});
