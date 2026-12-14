import { describe, expect, it } from "vitest";
import { CONTENT } from "../module/scripts/content/index.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

/** §714 (#358, step 3a): the pushes the text words "up to" are the player's choice (MOV-163, MOV-164). */
const pushOf = entry => entry.triggers.flatMap(t => t.do).find(step => step.type === "move");

describe("forced move up to", () => {
  it("the player-side pushes carry upTo (Repelling Blast, Shield of the Cavalier, Forceful Hand)", () => {
    for ( const id of ["repelling-blast", "shield-of-the-cavalier"] ) {
      expect(pushOf(CONTENT[id]), id).toMatchObject({ mode: "push", distance: 10, units: "ft", upTo: true });
    }
    expect(pushOf(CONTENT["forceful-hand"])).toMatchObject({ mode: "push", distance: "5 + 5 * @flags.dnd5e.summon.mod", units: "ft", follow: true, upTo: true });
  });

  it("a formula distance with upTo is a valid entry", () => {
    const entry = { triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: "5 + 5 * @flags.dnd5e.summon.mod", units: "ft", upTo: true }] }] };
    expect(validateEntry(entry, { facts: {} })).toEqual([]);
  });
});
