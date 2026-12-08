import { describe, it, expect } from "vitest";
import { attackLineSegments, segmentEntry } from "../module/scripts/core/attack/attack-line.mjs";

describe("ligne de visée : tronçons", () => {
  it("dégagée : un seul tronçon vert", () => {
    expect(attackLineSegments({ degree: "none" })).toEqual([{ from: 0, to: 1, kind: "clear" }]);
  });
  it("cible non vue : bleu", () => {
    expect(attackLineSegments({ degree: "none", unseen: true })).toEqual([{ from: 0, to: 1, kind: "unseen" }]);
  });
  it("abri partiel : vert puis orange à l'obstacle", () => {
    expect(attackLineSegments({ degree: "half", obstacleAt: 0.4 })).toEqual([
      { from: 0, to: 0.4, kind: "clear" }, { from: 0.4, to: 1, kind: "cover" }]);
  });
  it("abri sans obstacle sur l'axe : orange à mi-chemin", () => {
    expect(attackLineSegments({ degree: "threeQuarters" })[1]).toEqual({ from: 0.5, to: 1, kind: "cover" });
  });
  it("abri total : rouge à l'obstacle", () => {
    expect(attackLineSegments({ degree: "total", obstacleAt: 0.3 })).toEqual([
      { from: 0, to: 0.3, kind: "clear" }, { from: 0.3, to: 1, kind: "blocked" }]);
  });
  it("hors de portée : rouge au-delà, et l'emporte sur l'orange", () => {
    expect(attackLineSegments({ degree: "half", obstacleAt: 0.2, rangeEnd: 0.6, unseen: true })).toEqual([
      { from: 0, to: 0.2, kind: "unseen" }, { from: 0.2, to: 0.6, kind: "cover" }, { from: 0.6, to: 1, kind: "blocked" }]);
  });
  it("inatteignable : tout rouge", () => {
    expect(attackLineSegments({ degree: "none", unreachable: true })).toEqual([{ from: 0, to: 1, kind: "blocked" }]);
  });
});

describe("entrée dans un rectangle", () => {
  const r = { x: 100, y: 0, width: 100, height: 100 };
  it("traverse", () => expect(segmentEntry({ x: 0, y: 50 }, { x: 400, y: 50 }, r)).toBeCloseTo(0.25));
  it("manque", () => expect(segmentEntry({ x: 0, y: 150 }, { x: 400, y: 150 }, r)).toBeNull());
});

import { lineSagitta, linePoint, linePieces, pulseAlpha } from "../module/scripts/core/attack/attack-line.mjs";

describe("attack line look: curve and pulse", () => {
  const a = { x: 0, y: 0 }, b = { x: 1000, y: 0 };
  it("a gentle arc, capped by the grid, wider for a further line on the same ends", () => {
    expect(lineSagitta(0, 100)).toBe(0);
    expect(lineSagitta(500, 100)).toBeCloseTo(45);
    expect(lineSagitta(5000, 100)).toBe(80);
    expect(lineSagitta(500, 100, 1)).toBeGreaterThan(lineSagitta(500, 100));
  });
  it("the curve keeps its ends, its fractions on the axis, and bows at the middle", () => {
    expect(linePoint(a, b, 0, 80)).toEqual({ x: 0, y: 0 });
    expect(linePoint(a, b, 1, 80)).toEqual({ x: 1000, y: 0 });
    expect(linePoint(a, b, 0.5, 80)).toEqual({ x: 500, y: -80 });
    expect(linePoint(a, b, 0.3, 80).x).toBeCloseTo(300);
    expect(linePoint(a, b, 0.3, 0)).toEqual({ x: 300, y: 0 });
  });
  it("opposite directions bow to opposite sides: lines to one target turn the same way", () => {
    expect(linePoint(b, a, 0.5, 80)).toEqual({ x: 500, y: 80 });
  });
  it("pieces cover each segment exactly and keep its kind", () => {
    const pieces = linePieces([{ from: 0, to: 0.4, kind: "clear" }, { from: 0.4, to: 1, kind: "cover" }], 0.1);
    expect(pieces).toHaveLength(10);
    expect(pieces[0].from).toBe(0);
    expect(pieces[3].to).toBeCloseTo(0.4);
    expect(pieces[4]).toMatchObject({ kind: "cover" });
    expect(pieces.at(-1).to).toBe(1);
  });
  it("the pulse stays between its low opacity and 1, full at the crest", () => {
    expect(pulseAlpha(0)).toBe(1);
    expect(pulseAlpha(0.5)).toBeCloseTo(0.3);
    expect(pulseAlpha(3.25)).toBeGreaterThan(0.3);
    expect(pulseAlpha(3.25)).toBeLessThan(1);
  });
});
