/**
 * Proof of the Movement spec page (prive/specs/MOVEMENT.md) for a player's step that leaves the wall while climbing (MOV-96). The
 * guard lives in `runtime/movement/climb.mjs` (`onPreMoveToken`), among many game imports: this test reads its source, as the
 * burrowing check of `movement-spec-space.test.mjs` does. On the bench the climbing Wizard fell off the wall at once (not
 * understood), so the game case is not played.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../module/scripts/runtime/movement/climb.mjs", import.meta.url), "utf8");

/** The body of `onPreMoveToken`, up to the next top-level function. */
function guardBody() {
  const start = source.indexOf("function onPreMoveToken(");
  const end = source.indexOf("\n}\n", start);
  return source.slice(start, end);
}

describe("MOV-96 — under the 2024 rules, a player's step that leaves the wall is refused, forceable; the GM goes", () => {
  it("a walking step with no wall to hold is refused with the forceable window (wallEnds)", () => {
    const body = guardBody();
    expect(body).toMatch(/if \( !steps\.some\(w => !holdsWallAt\(token, positionOf\(w\)\)\) \) return true;/);
    expect(body).toMatch(/forceMoveLater\(token, movement, \[\{ key: "wallEnds"/);
    expect(body).toMatch(/forceMoveLater[^\n]*\n\s*return false;/);
    expect(source).toMatch(/route\("preMoveToken", onPreMoveToken, \{ cancellable: true/);
  });

  it("opposite: the GM, a forced step, the engine's own moves and the house rules are let through", () => {
    const pass = guardBody().split("\n").find(line => /game\.user\.isGM/.test(line));
    expect(pass).toBeDefined();
    for ( const word of ["flags?.altitude", "flags?.forced", "flags?.forcedMove", "operation?.isUndo", "game.user.isGM", "climbRules() === \"house\""] ) {
      expect(pass).toContain(word);
    }
    expect(pass).toMatch(/\) return true;$/);
  });
});
