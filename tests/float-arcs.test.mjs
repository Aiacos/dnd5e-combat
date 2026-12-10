import { describe, expect, it } from "vitest";
import { arcSlot, arcPath } from "../module/scripts/core/table/float-arcs.mjs";
import { floatOffset, floatFrame, floatEntrance } from "../module/scripts/core/table/float-text.mjs";

/**
 * Plays arcs on one token the way ui/feedback.mjs does (slot taken at start, released at the end, path from the slot) and returns the
 * worst overlap, as a share of the smaller box, between two texts readable at the same moment (alpha ≥ 0.5).
 * @param {Array<{at: number, w: number, h: number}>} texts   Start (ms), width and height on the canvas (px).
 */
function worstOverlap(texts, { grid=100, duration=4000, step=20 }={}) {
  const taken = [];
  let last = 1;
  const flying = texts.map(t => ({ ...t, end: t.at + duration }));
  const events = [...flying].sort((a, b) => a.at - b.at);
  let worst = 0;
  for ( let now = 0; now <= Math.max(...flying.map(f => f.end)); now += step ) {
    for ( const f of flying ) if ( f.slot && !f.released && (now >= f.end) ) { taken.splice(taken.indexOf(f.slot), 1); f.released = true; }
    for ( const f of events ) if ( !f.slot && (now >= f.at) ) {
      f.slot = arcSlot(taken, last);
      last = f.slot.side;
      taken.push(f.slot);
      const sameSide = flying.filter(o => o.slot && !o.released && (o.slot.side === f.slot.side)).map(o => o.h);
      f.path = arcPath(f.slot, { grid, spread: 1, width: f.w, height: Math.max(f.h, ...sameSide) });
    }
    const boxes = flying.filter(f => f.slot && !f.released).map(f => {
      const p = (now - f.at) / duration;
      const o = floatOffset(p, "arc", f.path);
      const k = floatEntrance(p, "pop").scale;
      const x = f.path.dx0 + o.dx;
      const y = f.path.dy0 + o.dy;
      return { a: floatFrame(p).alpha, x: x - (f.w * k / 2), y: y - (f.h * k / 2), w: f.w * k, h: f.h * k };
    }).filter(b => b.a >= 0.5);
    for ( let i = 0; i < boxes.length; i++ ) for ( let j = i + 1; j < boxes.length; j++ ) {
      const p = boxes[i]; const q = boxes[j];
      const ix = Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x));
      const iy = Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
      worst = Math.max(worst, (ix * iy) / Math.min(p.w * p.h, q.w * q.h));
    }
  }
  return worst;
}

describe("arcing floating texts (§400 lot 3, damage by type)", () => {
  it("takes the emptier side, then the lowest free lane on it", () => {
    expect(arcSlot([], 1)).toEqual({ side: -1, lane: 0 });
    expect(arcSlot([{ side: -1, lane: 0 }], -1)).toEqual({ side: 1, lane: 0 });
    expect(arcSlot([{ side: -1, lane: 0 }, { side: 1, lane: 0 }], 1)).toEqual({ side: -1, lane: 1 });
    // A freed lane is taken again first.
    expect(arcSlot([{ side: -1, lane: 1 }, { side: 1, lane: 0 }], 1)).toEqual({ side: -1, lane: 0 });
  });

  it("starts each lane beside the centre line and one lane higher", () => {
    const left = arcPath({ side: -1, lane: 0 }, { grid: 100, width: 30, height: 36 });
    const up = arcPath({ side: -1, lane: 1 }, { grid: 100, width: 30, height: 36 });
    expect(left.dx0).toBeLessThan(0);
    expect(left.dy0).toBeCloseTo(0);
    expect(up.dy0).toBeLessThan(-36);
    expect(up.spread).toBeGreaterThan(left.spread);
  });

  it("three damage types of one hit never cover each other (Discord report: a crossbow, three types)", () => {
    const hit = [{ at: 0, w: 26, h: 36 }, { at: 100, w: 26, h: 36 }, { at: 200, w: 30, h: 40 }];
    expect(worstOverlap(hit)).toBeLessThanOrEqual(0.2);
  });

  it("six types, and very different sizes, stay apart", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ at: i * 100, w: 24 + (i * 6), h: 32 + (i * 5) }));
    expect(worstOverlap(six)).toBeLessThanOrEqual(0.2);
    const sizes = [{ at: 0, w: 60, h: 70 }, { at: 100, w: 20, h: 28 }, { at: 200, w: 22, h: 30 }, { at: 300, w: 55, h: 64 }];
    expect(worstOverlap(sizes)).toBeLessThanOrEqual(0.2);
  });

  it("a second hit while the first is still in the air does not land on it", () => {
    const first = [{ at: 0, w: 26, h: 36 }, { at: 100, w: 26, h: 36 }, { at: 200, w: 30, h: 40 }];
    for ( const later of [400, 900, 1400, 2200, 3000] ) {
      const second = [{ at: later, w: 26, h: 36 }, { at: later + 100, w: 28, h: 38 }];
      expect(worstOverlap([...first, ...second]), `second hit at ${later} ms`).toBeLessThanOrEqual(0.2);
    }
  });
});
