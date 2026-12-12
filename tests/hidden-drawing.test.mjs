/**
 * §185 — a creature Hidden by the engine's Hide effect is not drawn on its enemies' screens (Discord, 2026-12-03 and 12-04: the
 * rules said « not seen », the core's sight still drew the token, which carries no Invisible status).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { modeDrawsHidden, SENSE_MODE, HEARING_MODE, DEVILS_SIGHT, LOCATING } from "../module/scripts/core/vision/light.mjs";

describe("which detection modes draw a Hidden creature", () => {
  it("no sight draws it: basic sight, light perception, Blindsight, Truesight, Devil's Sight, invisibility senses", () => {
    for ( const id of ["basicSight", "lightPerception", "blindsight", "seeAll", "seeInvisibility", "senseAll", "senseInvisibility",
      DEVILS_SIGHT.mode] ) expect(modeDrawsHidden(id), id).toBe(false);
  });
  it("the blind observer's hearing does not either (a Hidden creature is not heard)", () => {
    expect(modeDrawsHidden(HEARING_MODE)).toBe(false);
  });
  it("a sense that locates without sight still draws it (Tremorsense, issue #107)", () => {
    for ( const id of LOCATING ) expect(modeDrawsHidden(id), id).toBe(true);
  });
  it("the declared-sense mode judges a Hidden creature itself (`drawsSensed`)", () => {
    expect(modeDrawsHidden(SENSE_MODE)).toBe(true);
  });
});

describe("the screen follows the rules (ui/perception.mjs)", () => {
  const source = readFileSync(new URL("../module/scripts/ui/perception.mjs", import.meta.url), "utf8");
  const extend = source.slice(source.indexOf("function extend("), source.indexOf("Object.defineProperty(Extended"));
  it("every extended detection mode refuses a target Hidden from the observer, before the core's test", () => {
    const guard = extend.indexOf("!modeDrawsHidden(id) && hiddenFromSource(");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(extend.indexOf("!blocked && super.testVisibility("));
  });
  it("the rules' throwaway sources are left alone (canSee with ignoreHidden still detects: Search, passive Perception)", () => {
    const helper = source.slice(source.indexOf("function hiddenFromSource("), source.indexOf("function hiddenFromSource(") + 400);
    expect(helper).toMatch(/startsWith\(SIMULATED\)\s*\)\s*return false/);
  });
});
