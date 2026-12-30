import { describe, it, expect } from "vitest";
import { validateEntry } from "../module/scripts/core/content/entry.mjs";
import { sourceKeys } from "../module/scripts/core/content/source-keys.mjs";
import { SOURCE_IDENTIFIERS } from "../module/scripts/content/sources.mjs";
import { CONTENT } from "../module/scripts/content/index.mjs";

// Issue #518: Hand of Harm and Glorious Defense of Tasha's Cauldron of Everything (2014) share their names with two features of the
// Player's Handbook (2024), whose entries name activities the 2014 items do not have.

const FACTS = { "target.nearSelf": true, "target.isSelf": true, "self.seesTarget": true };
const UUID = id => `Compendium.dnd-tashas-cauldron.tcoe-character-options.Item.${id}`;
const NAMESAKES = [
  { source: "tcoemerHarmHand0", identifier: "tce-hand-of-harm", modern: "hand-of-harm", own: "8kT7HYNwBUKvLnjZ", theirs: "3LBCmLni9BQUpgcv" },
  { source: "tcoegloGloriousD", identifier: "tce-glorious-defense", modern: "glorious-defense", own: "3WTJIePN0OEsedx0", theirs: "PN4GTZbhMC6Qn20K" }
];

describe.each(NAMESAKES)("$identifier, told apart by its source", ({ source, identifier, modern, own, theirs }) => {
  it("the 2014 item is bound to its own identifier, on a sheet too", () => {
    const key = sourceKeys({ itemSource: UUID(source), itemId: "aaaaaaaaaaaaaaaa", actorId: "bbbbbbbbbbbbbbbb" }).find(k => k in SOURCE_IDENTIFIERS);
    expect(SOURCE_IDENTIFIERS[key]).toBe(identifier);
  });

  it("each printing's entry is valid and names its own activity only", () => {
    expect(validateEntry(CONTENT[identifier], { facts: FACTS })).toEqual([]);
    const text = JSON.stringify(CONTENT[identifier]), modernText = JSON.stringify(CONTENT[modern]);
    expect(text).toContain(own);
    expect(text).not.toContain(theirs);
    expect(modernText).toContain(theirs);
    expect(modernText).not.toContain(own);
  });

  it("the two printings follow the same rule: only the activity differs", () => {
    expect(JSON.parse(JSON.stringify(CONTENT[identifier]).replaceAll(own, theirs))).toEqual(JSON.parse(JSON.stringify(CONTENT[modern])));
  });
});
