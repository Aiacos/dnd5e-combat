/**
 * Coherence audit of 2026-12-23, defect 7: what is under the pointer is read by the shape Foundry's hover reads, never by the
 * rectangle — the area aim « on a token » (adapter/movement/space.mjs `aimAt`) and the faction chip dropped on the scene read it too.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { shapeHolds } from "../module/scripts/adapter/table/pointed.mjs";
import { aimAt } from "../module/scripts/adapter/movement/space.mjs";

/** A hexagon of a hex grid in rows, in the token's own coordinates: 100 px wide, 115 px tall, its four corners cut. */
const hexagon = { contains: (x, y) => (x >= 0) && (x <= 100) && (Math.abs(y - 57.5) <= 57.5 - (Math.abs(x - 50) * 0.575)) };
const CORNER = { x: 103, y: 103 }, CENTRE = { x: 150, y: 157 };

describe("an object holds a point by its shape", () => {
  it("in its own coordinates: the corner of a hex token's rectangle is outside its hexagon", () => {
    const token = { x: 100, y: 100, hitArea: hexagon };
    expect(shapeHolds(token, CENTRE)).toBe(true);
    expect(shapeHolds(token, CORNER)).toBe(false);
  });
  it("where it stands, when that is not where it is drawn (a committed move)", () => {
    const token = { x: 100, y: 100, hitArea: hexagon };
    expect(shapeHolds(token, { x: 350, y: 157 }, { x: 300, y: 100 })).toBe(true);
    expect(shapeHolds(token, CENTRE, { x: 300, y: 100 })).toBe(false);
  });
  it("an object not drawn yet holds nothing", () => {
    expect(shapeHolds({ x: 100, y: 100 }, CENTRE)).toBe(false);
    expect(shapeHolds(null, CENTRE)).toBe(false);
  });
});

describe("the area aim « on a token » (AOE-V06) reads the token's shape", () => {
  const scene = { grid: { sizeX: 100, sizeY: 100, size: 100, distance: 5 }, tokens: [], levels: null, regions: [] };
  const token = (id, object) => ({ id, parent: scene, hidden: false, sort: 0, object, _source: { x: 100, y: 100, width: 1, height: 1, elevation: 0 }, actor: null });
  beforeEach(() => {
    globalThis.game = { user: { isGM: true } };
    globalThis.canvas = { scene: null, tokens: { hover: null } };
  });

  it("a hex token: the corner of its rectangle, in the next hex, is bare ground; its hexagon is the token", () => {
    scene.tokens = [token("hex", { isVisible: true, hitArea: hexagon })];
    expect(aimAt(scene, CORNER).onToken).toBe(false);
    expect(aimAt(scene, CENTRE).token?.id).toBe("hex");
  });
  it("a token with no shape on this client (a scene not shown): its rectangle, as before", () => {
    scene.tokens = [token("bare", null)];
    expect(aimAt(scene, CORNER).token?.id).toBe("bare");
  });
});

describe("no reader of the Core tests a token's rectangle", () => {
  const files = dir => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : (name.endsWith(".mjs") ? [path] : []);
  });
  it("`bounds.contains` is nowhere in the module's scripts", () => {
    const found = files(join(import.meta.dirname, "..", "module", "scripts")).filter(path => /bounds\??\.contains\(/.test(readFileSync(path, "utf8")));
    expect(found).toEqual([]);
  });
  it("the faction chip dropped on the scene asks the menu's reader", () => {
    const source = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "ui", "factions.mjs"), "utf8");
    expect(source).toMatch(/const token = tokensAt\(\{ x: data\.x, y: data\.y \}\)\[0\];/);
  });
});
