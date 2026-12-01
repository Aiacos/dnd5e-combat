import { describe, it, expect } from "vitest";
import { readStatBlock, readUsage, readEntryAttack, looksLikeStatBlock } from "../module/scripts/core/text/statblock.mjs";
import { readsText } from "../module/scripts/core/text/npc-feature.mjs";
import { STATBLOCKS, damagedLikePdf, oneValuePerLine, oneLine } from "./fixtures/srd-statblocks.mjs";

const VARIANTS = { clean: t => t, pdf: damagedLikePdf, oneValuePerLine, oneLine };

/** What a reading got wrong against a fixture's expectations (empty: all right). */
function mismatches(fixture, reading) {
  const h = reading.header, e = fixture.expect, bad = [];
  const check = (key, got, want) => { if ( JSON.stringify(got) !== JSON.stringify(want) ) bad.push(`${key}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); };
  check("name", h.name?.value, e.name);
  check("size", h.size?.value, e.size);
  check("type", h.type?.value, e.type);
  check("ac", h.ac?.value, e.ac);
  check("hp", h.hp?.value, e.hp);
  check("cr", h.cr?.value, e.cr);
  if ( e.pb ) check("pb", h.pb?.value, e.pb);
  if ( e.acNote ) check("ac note", h.ac?.note, e.acNote);
  check("layout", reading.layout, fixture.layout);
  check("language", reading.language.language, fixture.language);
  check("six abilities", Object.keys(h.abilities?.value ?? {}).length, 6);
  for ( const [k, v] of Object.entries(e.abilities ?? {}) ) check(`ability ${k}`, h.abilities?.value?.[k]?.value, v);
  for ( const [k, v] of Object.entries(e.skills ?? {}) ) check(`skill ${k}`, h.skills?.value?.[k], v);
  for ( const [k, v] of Object.entries(e.speed ?? {}) ) check(`speed ${k}`, h.speed?.value?.[k], v);
  for ( const [k, v] of Object.entries(e.senses ?? {}) ) check(`sense ${k}`, h.senses?.value?.[k], v);
  if ( e.hover ) check("hover", h.speed?.hover, true);
  for ( const key of ["resistances", "immunities", "vulnerabilities", "conditionImmunities", "languages"] ) if ( e[key] ) check(key, h[key]?.value, e[key]);
  if ( e.legendaryActions ) check("legendary actions", h.legendaryActions?.value, e.legendaryActions);
  if ( e.legendaryResistances ) check("legendary resistances", h.legendaryResistances?.value, e.legendaryResistances);
  check("entries", reading.entries.map(x => x.name), e.entries);
  if ( e.sections ) check("sections", reading.entries.map(x => x.section), e.sections);
  for ( const [n, b] of Object.entries(e.attacks ?? {}) ) check(`attack ${n}`, reading.entries.find(x => x.name === n)?.attack?.bonus, b);
  const saves = { ...(e.saves2 ?? {}), ...Object.fromEntries(Object.entries(e.saves ?? {}).filter(([, v]) => Array.isArray(v))) };
  for ( const [n, [ability, dc]] of Object.entries(saves) ) {
    const s = reading.entries.find(x => x.name === n)?.save;
    check(`save ${n}`, s && [s.ability, s.dc], [ability, dc]);
  }
  for ( const [k, v] of Object.entries(e.saves ?? {}) ) if ( v === true ) {
    const proficient = (h.saves?.value?.[k] !== undefined) || (h.abilities?.value?.[k]?.save !== h.abilities?.value?.[k]?.mod);
    check(`save proficiency ${k}`, proficient, true);
  }
  for ( const [n, u] of Object.entries(e.usage ?? {}) ) for ( const [k, v] of Object.entries(u) ) check(`usage ${n}.${k}`, reading.entries.find(x => x.name === n)?.usage?.[k], v);
  check("warnings", [...new Set(reading.warnings.map(w => w.code))].filter(c => c !== "repaired"), e.warnings);
  return bad;
}

describe("stat-block reader: SRD 5.2 / 5.1 and invented stat blocks", () => {
  for ( const fixture of STATBLOCKS ) {
    for ( const [variant, make] of Object.entries(VARIANTS) ) {
      it(`${fixture.id} (${variant})`, () => {
        expect(mismatches(fixture, readStatBlock(make(fixture.text)))).toEqual([]);
      });
    }
  }

  it("keeps every value with the fragment it was read from", () => {
    const r = readStatBlock(STATBLOCKS[0].text);
    for ( const f of ["ac", "hp", "speed", "skills", "senses", "languages", "cr"] ) {
      expect(r.text.slice(r.header[f].start, r.header[f].end)).toBe(r.header[f].fragment);
    }
    const scimitar = r.entries.find(e => e.name === "Scimitar");
    expect(r.text.slice(scimitar.attack.start, scimitar.attack.end)).toBe(scimitar.attack.fragment);
  });

  it("says when the one-value-per-line layout was read", () => {
    expect(readStatBlock(oneValuePerLine(STATBLOCKS[0].text)).oneValuePerLine).toBe(true);
    expect(readStatBlock(STATBLOCKS[0].text).oneValuePerLine).toBe(false);
  });

  it("converts metres to feet and says so", () => {
    const r = readStatBlock(STATBLOCKS.find(f => f.language === "fr").text);
    expect(r.header.speed.value.walk).toBe(40);
    expect(r.header.speed.converted).toBe(true);
    expect(r.entries.find(e => e.name === "Morsure").attack.reach).toBe(5);
    expect(r.entries.find(e => e.name === "Souffle de cendres").area).toMatchObject({ shape: "cone", size: 15 });
    expect(r.warnings.map(w => w.code)).toContain("metresConverted");
  });

  it("reports what does not add up, and fixes nothing", () => {
    const text = STATBLOCKS.find(f => f.id === "ogre-2024").text.replace("HP 68 (8d10 + 24)", "HP 70 (8d10 + 24)")
      .replace("Melee Attack Roll: +6", "Melee Attack Roll: +8").replace("Str 19 +4 +4", "Str 19 +3 +4");
    const r = readStatBlock(text);
    expect(r.header.hp.value).toBe(70);
    const codes = r.warnings.map(w => w.code);
    expect(codes).toEqual(expect.arrayContaining(["hpAverage", "toHit", "abilityMod"]));
    expect(r.warnings.find(w => w.code === "toHit")).toMatchObject({ entry: "Greatclub", read: 8, expected: 6 });
  });

  it("finds two page columns mixed: a cut entry and a label inside another", () => {
    const ogre = STATBLOCKS.find(f => f.id === "ogre-2024").text;
    // The right column (the header of another creature) cut into the left one in the middle of the Greatclub entry.
    const mixed = ogre.replace("Hit: 13 (2d8 + 4) Bludgeoning damage.", "Hit: 13 (2d8 + 4) Bludgeoning\nArmor Class 12 Hit Points 30 (4d8 + 12) Speed 30 ft.\ndamage.");
    const codes = readStatBlock(mixed).warnings.map(w => w.code);
    expect(codes).toContain("labelInEntry");
    const cut = readStatBlock(ogre.replace("Hit: 11 (2d6 + 4) Piercing damage.", "Hit: 11 (2d6 + 4) Piercing damage and the"));
    expect(cut.warnings.map(w => w.code)).toContain("cutEntry");
  });

  it("reads usage notes", () => {
    expect(readUsage("Recharge 5–6".replace("–", "-"))).toEqual({ recharge: 5 });
    expect(readUsage("3/Day")).toEqual({ perDay: 3 });
    expect(readUsage("1/Day each")).toEqual({ perDay: 1, each: true });
    expect(readUsage("Recharges after a Short or Long Rest")).toEqual({ rest: "sr" });
    expect(readUsage("Costs 2 Actions")).toEqual({ cost: 2 });
    expect(readUsage("3/Day, or 4/Day in Lair")).toEqual({ perDay: 3 });
    expect(readUsage("Human Form Only")).toEqual({ note: "Human Form Only" });
    expect(readUsage("recharge 5-6")).toEqual({ recharge: 5 });
  });

  it("reads a thrown weapon: melee with a range", () => {
    const a = readEntryAttack("Melee or Ranged Attack Roll: +6, reach 5 ft. or range 30/120 ft. Hit: 11 (2d6 + 4) Piercing damage.");
    expect(a).toMatchObject({ kind: "melee", thrown: true, bonus: 6, reach: 5, range: 30, long: 120 });
  });

  it("tells a stat block from another text", () => {
    expect(looksLikeStatBlock(STATBLOCKS[0].text)).toBe(true);
    expect(looksLikeStatBlock(STATBLOCKS[10].text)).toBe(true);
    expect(looksLikeStatBlock("Fireball\nLevel 3 Evocation (Sorcerer, Wizard)\nCasting Time: Action")).toBe(false);
  });
});

describe("readsText: what the engine reads in play from an NPC feature", () => {
  const claws = "<p>Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 7 (2d4 + 2) slashing damage. If the target is a creature other than an elf or undead, it must succeed on a DC 10 Constitution saving throw or be paralyzed for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.</p>";
  it("reads the repeated save of a paralysing claw", () => {
    const r = readsText({ html: claws, identifier: "ghoul-claws", name: "Claws", activities: [{ id: "a".repeat(16), type: "attack" }, { id: "b".repeat(16), type: "save", effects: ["c".repeat(16)] }],
      effects: [{ id: "c".repeat(16), statuses: ["paralyzed"] }] });
    expect(r.english).toBe(true);
    expect(r.entry).not.toBeNull();
    expect(r.keys).toContain("triggers");
  });
  it("knows a Multiattack and a Legendary Resistance by their identifier or name", () => {
    expect(readsText({ html: "<p>The ghoul makes two Bite attacks.</p>", identifier: "ghoul-multiattack", name: "Multiattack" }).handled).toEqual(["multiattack"]);
    expect(readsText({ html: "<p>If the dragon fails a saving throw, it can choose to succeed instead.</p>", identifier: "red-dragon-legendary-resistance",
      name: "Legendary Resistance" }).handled).toEqual(["legendaryResistance"]);
  });
  it("reads nothing in a French text, and says so", () => {
    const r = readsText({ html: "<p>La cible doit réussir un jet de sauvegarde de Constitution DD 10 ou être paralysée pendant 1 minute. Elle peut refaire le jet à la fin de chacun de ses tours.</p>" });
    expect(r.english).toBe(false);
    expect(r.entry).toBeNull();
  });
  it("reads nothing in a plain attack", () => {
    expect(readsText({ html: "<p>Melee Attack Roll: +6, reach 5 ft. Hit: 13 (2d8 + 4) Bludgeoning damage.</p>", activities: [{ id: "a".repeat(16), type: "attack" }] }).entry).toBeNull();
  });
});
