/**
 * Turn spec (prive/specs/TURN.md): two sentences the engine does not follow today (2026-12-11). Nothing in module/ changes here: each
 * guard marks the target `fails` and lists today's exceptions, so the gap cannot grow unseen. When the user decides and the code
 * changes, the `fails` test passes, fails as a marker, and must become an ordinary test.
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

  // Engine differs: the engine keeps `dodging` (budget flag `dodging`, the native status synced from it in runtime/effects/conditions.mjs
  // `wantedStatuses`) until the creature's next turn, and the attack reads the raw status (core/effects/conditions.mjs TARGET_DISADVANTAGE).
  // Only dnd5e's own part (Advantage on Dexterity saves) is suppressed, by dnd5e (Actor5e#hasConditionEffect).
  it.fails("an Incapacitated or Grappled (Speed 0) dodging target gives no Disadvantage", () => {
    expect(against(["dodging", "incapacitated"])).not.toContain("dodging");
    expect(against(["dodging", "grappled"])).not.toContain("dodging");
  });

  it("today: Dodge's Disadvantage stays while Incapacitated, Grappled or Restrained", () => {
    for ( const status of ["incapacitated", "grappled", "restrained"] ) expect(against(["dodging", status]), status).toContain("dodging");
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

  // Engine differs: only the content triggers check the direction (runtime/engine/triggers.mjs `onTurnChange`, `turnWentBack`). Burning
  // (runtime/effects/burning.mjs `onTurnStart`: 1d4 fire), Regeneration (runtime/monsters/regeneration.mjs `onTurnChange`: Hit Points back)
  // and the Death Saving Throw (runtime/health/death.mjs `onTurnChange`) run again when the GM goes back to that creature's turn.
  it.fails("every start of turn effect checks the direction of the turn change", () => {
    expect(TURN_START_EFFECTS.filter(f => !checksDirection(f))).toEqual([]);
  });

  it("today these do not (a new one fails here)", () => {
    expect(TURN_START_EFFECTS.filter(f => !checksDirection(f)))
      .toEqual(["runtime/effects/burning.mjs", "runtime/monsters/regeneration.mjs", "runtime/health/death.mjs"]);
  });
});
