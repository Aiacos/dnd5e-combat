import { describe, expect, it } from "vitest";
import { NPC_CHOICES, takesStrongestWithoutAsking } from "../module/scripts/core/engine/npc-choices.mjs";

/** #358 step 3b (MOV-165): who is asked an "up to" distance. */
describe("npcChoices: a creature the GM plays", () => {
  it("a creature no player owns takes the full distance by default", () => {
    expect(NPC_CHOICES[0]).toBe("max");
    expect(takesStrongestWithoutAsking({ playerOwned: false, setting: NPC_CHOICES[0] })).toBe(true);
    // A world that never stored the setting, or a value this version does not know, reads as the default.
    expect(takesStrongestWithoutAsking({ playerOwned: false })).toBe(true);
    expect(takesStrongestWithoutAsking({ playerOwned: false, setting: "other" })).toBe(true);
  });

  it("set to ask, the GM is asked", () => {
    expect(takesStrongestWithoutAsking({ playerOwned: false, setting: "ask" })).toBe(false);
  });

  it("a creature a player owns asks, whatever the setting", () => {
    for ( const setting of [undefined, "max", "ask"] ) expect(takesStrongestWithoutAsking({ playerOwned: true, setting })).toBe(false);
  });
});
