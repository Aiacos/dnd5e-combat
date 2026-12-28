import { describe, it, expect } from "vitest";
import { holdsGroundPress } from "../module/scripts/core/movement/ground-click.mjs";

const PRESS = { releases: true, clickMoves: true, hasToken: true, selecting: true, overToken: false, overNote: false, button: 0, plain: true };

describe("the left press on a free square with Foundry's « Left-Click to Release Objects » on (MOV-184)", () => {
  it("is held when Foundry would deselect the token the click moves", () => {
    expect(holdsGroundPress(PRESS)).toBe(true);
  });

  it.each([
    ["Foundry's setting off", { releases: false }],
    ["click-to-move off", { clickMoves: false }],
    ["no token in hand, or several", { hasToken: false }],
    ["another tool", { selecting: false }],
    ["over a token", { overToken: true }],
    ["over a journal pin", { overNote: true }],
    ["another button", { button: 2 }],
    ["a modifier key", { plain: false }]
  ])("opposite: stays Foundry's — %s", (_, change) => {
    expect(holdsGroundPress({ ...PRESS, ...change })).toBe(false);
  });
});
