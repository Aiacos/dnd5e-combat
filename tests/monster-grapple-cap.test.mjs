import { describe, it, expect } from "vitest";
import { monsterGrappleCap, monsterTextLayer } from "../module/scripts/core/monsters/monster-layer.mjs";
import { validateEntry, mergeEntries } from "../module/scripts/core/content/content.mjs";

// #471: the number of limbs an attack grapples with, read from its own text. Every sentence here is written for the test.
const GRAPPLED = "&amp;Reference[Grappled apply=false]";
const text = tail => `<p>[[/attack extended]]. [[/damage average extended]]. A Medium or smaller target has the ${GRAPPLED} condition ${tail}</p>`;

describe("#471: how many creatures one attack can hold", () => {
  it("reads the number of limbs after the escape DC", () => {
    expect(monsterGrappleCap(text("(escape DC [[lookup @skills.ath.passive]]) from one of two hooks."))).toBe(2);
    expect(monsterGrappleCap(text("(escape DC 15) from one of six feelers, and it has the &amp;Reference[Restrained] condition until the grapple ends."))).toBe(6);
    expect(monsterGrappleCap(text("(escape DC 15) from one of ten feelers."))).toBe(10);
  });
  it("accepts a digit, a possessive, no escape DC, plain text without enrichers", () => {
    expect(monsterGrappleCap(text("(escape DC 15) from one of 3 hooks."))).toBe(3);
    expect(monsterGrappleCap(text("(escape DC 15) from one of its two hooks."))).toBe(2);
    expect(monsterGrappleCap(text("from one of four hooks."))).toBe(4);
    expect(monsterGrappleCap("The target has the Grappled condition (escape DC 12) from one of eight hooks.")).toBe(8);
  });
  it("opposite: no number of limbs, no cap", () => {
    expect(monsterGrappleCap(text("(escape DC 15)."))).toBeNull();
    expect(monsterGrappleCap(text("(escape DC 15) from both hooks."))).toBeNull();
    expect(monsterGrappleCap(text("(escape DC 15) from all eight feelers."))).toBeNull();
    expect(monsterGrappleCap(text("(escape DC 15) from two of ten feelers."))).toBeNull();
    expect(monsterGrappleCap(text("(escape DC 15) from one of several hooks."))).toBeNull();
    expect(monsterGrappleCap("")).toBeNull();
    expect(monsterGrappleCap(null)).toBeNull();
  });
  it("opposite: \"one of N\" about something else than the grapple", () => {
    expect(monsterGrappleCap(text("(escape DC 15). The beast then vanishes through one of two doors."))).toBeNull();
    expect(monsterGrappleCap("<p>The target has the &amp;Reference[Poisoned] condition from one of two stings.</p>")).toBeNull();
    expect(monsterGrappleCap("<p>The beast chooses one of two creatures it has Grappled.</p>")).toBeNull();
  });
  it("the text layer carries it as a valid entry, beside what the content declares", () => {
    const layer = monsterTextLayer({ html: text("(escape DC 15) from one of two hooks.") });
    expect(layer).toEqual({ grapples: { max: 2 } });
    expect(validateEntry(layer)).toEqual([]);
    expect(monsterTextLayer({ html: text("(escape DC 15).") })?.grapples).toBeUndefined();
    expect(mergeEntries([layer, { grapples: { by: "summon" } }]).grapples).toEqual({ max: 2, by: "summon" });
  });
  it("grapples.max is a whole number, 1 at least", () => {
    expect(validateEntry({ grapples: { max: 1 } })).toEqual([]);
    for ( const max of [0, -1, 1.5, "2", null] ) expect(validateEntry({ grapples: { max } })).toEqual([expect.stringContaining("grapples.max")]);
    expect(validateEntry({ grapples: { one: true, max: 2 } })).toEqual([expect.stringContaining("grapples: one or max")]);
  });
});
