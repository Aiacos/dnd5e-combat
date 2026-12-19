import { describe, it, expect } from "vitest";
import { exchangeSpots } from "../module/scripts/core/movement/exchange.mjs";

const G = 100;
const t = (cx, cy, size = 1) => ({ x: cx * G, y: cy * G, w: size * G, h: size * G });
const at = (x, y) => ({ x: x * G, y: y * G });

describe("exchangeSpots", () => {
  it("equal sizes: each takes the other's corner, whatever the direction", () => {
    expect(exchangeSpots(t(5, 5), t(6, 5))).toEqual({ a: at(6, 5), b: at(5, 5) });
    expect(exchangeSpots(t(5, 5), t(4, 4))).toEqual({ a: at(4, 4), b: at(5, 5) });
    expect(exchangeSpots(t(5, 5, 2), t(8, 5, 2))).toEqual({ a: at(8, 5), b: at(5, 5) });
  });
  it("orthogonal, Medium at (5,5) and Large at (6,5): the Large takes (5,5), the Medium goes to (7,5)", () => {
    expect(exchangeSpots(t(5, 5), t(6, 5, 2))).toEqual({ a: at(7, 5), b: at(5, 5) });
  });
  it("the same pair the other way round, and the other axis", () => {
    expect(exchangeSpots(t(6, 5, 2), t(5, 5))).toEqual({ a: at(5, 5), b: at(7, 5) });
    expect(exchangeSpots(t(5, 5), t(5, 6, 2))).toEqual({ a: at(5, 7), b: at(5, 5) });
  });
  it("the gap between them is kept", () => {
    expect(exchangeSpots(t(5, 5), t(7, 5, 2))).toEqual({ a: at(8, 5), b: at(5, 5) });
  });
  it("diagonal: both axes do it", () => {
    expect(exchangeSpots(t(5, 5), t(6, 6, 2))).toEqual({ a: at(7, 7), b: at(5, 5) });
  });
  it("the result never overlaps, for every placement of a Medium next to a Large", () => {
    const overlap = (p, s, q, u) => (p.x < q.x + u) && (q.x < p.x + s) && (p.y < q.y + u) && (q.y < p.y + s);
    for ( let dx = -2; dx <= 2; dx++ ) for ( let dy = -2; dy <= 2; dy++ ) {
      const medium = { x: 10 * G, y: 10 * G, w: G, h: G }, large = { x: (10 + dx) * G, y: (10 + dy) * G, w: 2 * G, h: 2 * G };
      if ( overlap(medium, G, large, 2 * G) ) continue;   // not a legal start
      const r = exchangeSpots(medium, large);
      expect(overlap(r.a, G, r.b, 2 * G)).toBe(false);
    }
  });
});
