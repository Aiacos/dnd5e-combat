import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { SHAPES, compare } from "../tools/corpus-web.mjs";

/**
 * The text reader against spells laid out the way web pages print them (tools/corpus-web.mjs): a sample of spells under an open
 * licence (tests/fixtures/open-spells.json — System Reference Documents 5.1 and 5.2, Adventurer's Guide, Spells That Don't Suck,
 * all CC-BY-4.0, attribution in tests/fixtures/README.md), each rendered in every shape and compared with the right answer the
 * source gives for it. The full corpus (1 209 spells) is measured by `node tools/corpus-web.mjs`.
 */
const { spells } = JSON.parse(readFileSync(new URL("./fixtures/open-spells.json", import.meta.url), "utf8"));
const HEADER = ["name", "nature", "level", "school", "ritual", "concentration", "activation", "range", "duration", "components"];

describe("spells copied from web pages", () => {
  it("the sample covers every document, cantrips, rituals, saves, attacks and areas", () => {
    expect(new Set(spells.map(s => s.document.key)).size).toBe(4);
    for ( const test of [s => s.level === 0, s => s.ritual, s => s.saving_throw_ability, s => s.attack_roll, s => s.shape_type] ) expect(spells.some(test)).toBe(true);
  });

  for ( const shape of Object.keys(SHAPES) ) {
    it(`${shape}: every header field is read right`, () => {
      const wrong = [];
      for ( const s of spells ) {
        const { misses } = compare(s, SHAPES[shape](s));
        for ( const m of misses.filter(m => HEADER.includes(m.key)) ) wrong.push(`${s.key} ${m.key}: want ${JSON.stringify(m.want)}, read ${JSON.stringify(m.have)}`);
      }
      expect(wrong).toEqual([]);
    });

    it(`${shape}: the save, the damage and the area are read in most spells that have them`, () => {
      const tally = {};
      for ( const s of spells ) {
        const { fields, misses } = compare(s, SHAPES[shape](s));
        for ( const f of fields.filter(f => ["save", "damage", "area"].includes(f)) ) {
          tally[f] ??= { tried: 0, ok: 0 };
          tally[f].tried++;
          if ( !misses.some(m => m.key === f) ) tally[f].ok++;
        }
      }
      for ( const [f, { tried, ok }] of Object.entries(tally) ) expect(ok / tried, `${f}: ${ok}/${tried}`).toBeGreaterThanOrEqual(0.8);
    });
  }
});
