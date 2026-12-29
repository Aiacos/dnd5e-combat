/** What the Monster Manual entries say under a feature the Core already reads in the creature's text: they must not say less than the text. */
import { describe, expect, it } from "vitest";
import { CONTENT, SOURCES } from "../module/scripts/content/index.mjs";
import { mergeEntries } from "../module/scripts/core/content/content.mjs";
import { monsterTextLayer } from "../module/scripts/core/monsters/monster-layer.mjs";

describe("Monster Manual features over the text layer", () => {
  it("Whirlwind keeps the \"up to\" of its push: the declared triggers replace the ones read in the text", () => {
    // A sentence of our own, with the wording the reader knows.
    const text = monsterTextLayer({ html: "<p>Failure: the target is pushed up to 20 feet straight away from the whirler.</p>",
      activities: [{ id: "GQzr4EMMm6kkZVdC", type: "save" }] });
    const push = [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 20, units: "ft", upTo: true }] }];
    expect(text.triggers).toEqual(push);
    const id = SOURCES.mmWhirlwind00000;
    expect(id).toBe("xmm-air-elemental-whirlwind");
    expect(mergeEntries([text, CONTENT[id]]).triggers).toEqual(push);
  });
});
