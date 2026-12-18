/**
 * Turn spec (prive/specs/TURN.md). TRN-75 (#395) was fixed on 2026-12-16 (§728): its guard is now an ordinary test. TRN-110 (#396) was fixed on 2026-12-14: its guard is now an ordinary test that fails if a start of turn
 * effect stops checking the direction of the turn change.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { attackModifiers } from "../module/scripts/core/effects/conditions.mjs";

describe("TRN-75 — Dodge ends early when Incapacitated or at Speed 0", () => {
  const against = target => attackModifiers({ attacker: [], target, adjacent: true, ranged: false }).disadvantage.map(r => r.key);

  it("a dodging target that can act gives Disadvantage to who attacks it", () => {
    expect(against(["dodging"])).toContain("dodging");
  });

  // §728 (#395), fixed on 2026-12-16: the attack rule stops reading `dodging` on a target with a condition that ends it, and the
  // runtime clears the budget's `dodging` for good (runtime/effects/dodge-loss.mjs, a Speed set to 0 by an effect included).
  it("an Incapacitated or Grappled (Speed 0) dodging target gives no Disadvantage", () => {
    for ( const status of ["incapacitated", "stunned", "unconscious", "grappled", "restrained"] ) expect(against(["dodging", status]), status).not.toContain("dodging");
  });

  it("Prone or Poisoned keep the Dodge", () => {
    for ( const status of ["prone", "poisoned"] ) expect(against(["dodging", status]), status).toContain("dodging");
  });
});

const ROOT = join(import.meta.dirname, "..", "module", "scripts");
const files = (() => {
  const out = [];
  const walk = d => {
    for ( const name of readdirSync(d) ) {
      const path = join(d, name);
      if ( statSync(path).isDirectory() ) walk(path);
      else if ( name.endsWith(".mjs") ) out.push(path);
    }
  };
  walk(ROOT);
  return out;
})();
const source = new Map(files.map(f => [relative(ROOT, f).replaceAll("\\", "/"), readFileSync(f, "utf8")]));

/**
 * Start-of-turn effects that roll or apply something each time the turn changes (TRN-111, TRN-112), by the file that runs them.
 * Areas (runtime/areas/areas.mjs) are left out: they remember each creature hit per turn key, so going back to the same turn does not
 * hit again.
 */
const TURN_START_EFFECTS = ["runtime/engine/triggers.mjs", "runtime/effects/burning.mjs", "runtime/monsters/regeneration.mjs",
  "runtime/health/death.mjs"];
const checksDirection = file => /\bturnWentBack\(/.test(source.get(file));

describe("TRN-110 — going back to the previous turn plays no start of turn effect again", () => {
  it("each listed file registers a combatTurnChange handler", () => {
    for ( const file of TURN_START_EFFECTS ) expect(source.get(file), file).toMatch(/route\("combatTurnChange"/);
  });

  // Fixed for #396 (§716): Burning (runtime/effects/burning.mjs), Regeneration (runtime/monsters/regeneration.mjs) and the Death Saving
  // Throw (runtime/health/death.mjs) skip a backward turn change like the content triggers do, with the same `turnWentBack`.
  it("every start of turn effect checks the direction of the turn change", () => {
    expect(TURN_START_EFFECTS.filter(f => !checksDirection(f))).toEqual([]);
  });

});
