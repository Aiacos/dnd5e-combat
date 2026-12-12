import { describe, it, expect } from "vitest";
import { readText, MECHANIC_STATUSES, MANUAL_REASONS } from "../module/scripts/core/text/spell-text.mjs";
import { normalizeText } from "../module/scripts/core/text/normalize.mjs";
import { BRICK_KINDS } from "../module/scripts/core/text/bricks.mjs";
import { RECIPES, buildEntry } from "../module/scripts/core/content/recipes.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { readFileSync } from "node:fs";

/**
 * A pasted text read so that every rule sentence ends in one status a window can show (recipe / native / manual / unread), and
 * the shapes a copied web page puts around a spell (links, tag lines, trailing "Classes:"). Every text here is INVENTED: it imitates
 * the layout of a page, not the words of a book.
 */
const BRAMBLE = [
  "Bramble Ward",
  "[Level 4 Abjuration](https://example.org/spells?level=4&school=abjuration)",
  "[Sample Grimoire](https://example.org/sources/sg)",
  "Casting Time: 1 action",
  "Range: Self",
  "Components: V, S, M (a sprig of holly)",
  "Duration: [Concentration](https://example.org/rules/concentration), up to 10 minutes",
  "Barbed vines coil around you. Whenever a creature within 5 feet of you hits you with an attack, the vines lash back, dealing it 2d8 piercing damage. While the spell lasts, you have resistance to slashing damage, and you are heavily obscured to creatures more than 10 feet away.",
  "Each creature of your choice in a 20-foot emanation must make a Strength saving throw or take 3d6 piercing damage. Plants make this saving throw with disadvantage. Undead and constructs aren't affected by this spell. Dim light within 30 feet of you becomes darkness.",
  "Classes: [Druid](https://example.org/classes/druid), [Ranger](https://example.org/classes/ranger)"
].join("\n");

const TIDE = [
  "[Brine Crash](https://example.org/spells/brine-crash)", "",
  "Level 3 Conjuration", "",
  "Casting Time: 1 action", "",
  "Range: 120 feet", "",
  "Components: V, S, M (a drop of seawater)", "",
  "Duration: Instantaneous", "",
  "A wall of brine crashes down. The area can be up to 30 feet long, up to 10 feet wide, and up to 10 feet tall. Each creature in that area must make a Dexterity saving throw. On a failed save, a creature takes 4d8 bludgeoning damage and is knocked [prone](https://example.org/conditions/prone). On a successful save, a creature takes half as much damage and isn’t knocked prone. The brine then spreads out across the ground, extinguishing unprotected flames in its area and within 30 feet of it."
].join("\n");

const one = (r, kind) => r.mechanics.find(m => m.kind === kind);

describe("text reader: links, tag lines, header values, trailer", () => {
  it("resolves Markdown links to their words and drops bare addresses, whatever the markup", () => {
    const { text, repairs } = normalizeText("Range: Self\nSee [Fire](https://x.org/a_(b)) and https://example.org/page. Done.");
    expect(text).toBe("Range: Self\nSee Fire and. Done.");
    expect(text).not.toMatch(/https?:|\]\(/);
    expect(repairs.links).toBe(2);
    expect(normalizeText("<p>A [Prone](u) target.</p>").text).toBe("A Prone target.");
    expect(normalizeText("![map](https://x.org/m.png) Text.").text).toBe("Text.");
  });

  it("keeps the name, the header and the description apart when every line is a single break", () => {
    for ( const text of [BRAMBLE, BRAMBLE.replaceAll("\n", "\n\n")] ) {
      const r = readText({ text });
      expect(r.name.value).toBe("Bramble Ward");
      expect(r.header.level.value).toBe(4);
      expect(r.header.duration).toMatchObject({ units: "minute", value: 10, confidence: "exact" });
      expect(r.header.concentration.value).toBe(true);
      expect(r.text.slice(r.body.start, r.body.end)).toMatch(/^Barbed vines coil around you\./);
      expect(r.text.slice(r.body.start, r.body.end)).toMatch(/becomes darkness\.$/);
      expect(r.trailer).toEqual([expect.objectContaining({ label: "Classes", value: "Druid, Ranger" })]);
      // The class list ends no sentence: the text is not reported as cut.
      expect(r.warnings.map(w => w.code)).not.toContain("unfinished");
    }
  });

  it("a last header label whose value is in no known form stops at its sentence, never swallows the body", () => {
    const r = readText({ text: "Gloom Bell\nLevel 1 Illusion\nCasting Time: 1 action\nRange: 30 feet\nDuration: Until the next new moon. A bell tolls. Each creature in a 10-foot cube must succeed on a Wisdom saving throw or have the Frightened condition." });
    expect(r.header.duration.confidence).toBe("guess");
    expect(r.header.duration.fragment).toBe("Until the next new moon.");
    expect(one(r, "save")).toBeTruthy();
  });

  it("a title followed by tag lines keeps only the title", () => {
    const r = readText({ text: "Ember Thread\n[Sample Grimoire p. 12](https://example.org/sg)\n[Level 2 Evocation](https://example.org/l2)\nCasting Time: 1 action\nRange: 60 feet\nComponents: V\nDuration: Instantaneous\nA thread of fire. A target takes 2d6 fire damage." });
    expect(r.name.value).toBe("Ember Thread");
  });
});

describe("text reader: new rules", () => {
  const r = readText({ text: BRAMBLE });

  it("retaliation within N feet, any attack, 'dealing it': a recipe with its distance, and a mark on the caster", () => {
    const m = one(r, "retaliation");
    expect(m).toMatchObject({ status: "recipe", confidence: "exact", recipe: "retaliation" });
    expect(m.recipeValues).toMatchObject({ formula: "2d8", damageType: "piercing", carrier: "effect", meleeOnly: false,
      condition: [{ fact: "target.within", arg: { distance: 5, units: "ft" } }] });
    expect(one(r, "casterMark")).toMatchObject({ status: "recipe", recipe: "casterMark" });
    // Its damage is the rule's, not the activity's.
    expect(r.mechanics.filter(x => x.kind === "damage").map(x => x.values.formula)).toEqual(["3d6"]);
    // An item that already has an effect of its own needs no mark.
    const own = readText({ text: BRAMBLE, effects: [{ id: "e1", statuses: [] }] });
    expect(one(own, "casterMark")).toBeUndefined();
  });

  it("a melee-only retaliation still reads", () => {
    const m = one(readText({ text: "Thorn Skin. A creature that hits you with a melee attack takes 1d6 piercing damage." }), "retaliation");
    expect(m.recipeValues).toMatchObject({ meleeOnly: true, formula: "1d6" });
    expect(m.recipeValues.condition).toBeUndefined();
  });

  it("per-type Disadvantage on the save, and creature types left out", () => {
    expect(one(r, "saveByCreatureType")).toMatchObject({ status: "recipe", recipeValues: { creatureTypes: ["plant"], saveMode: "disadvantage" } });
    expect(one(r, "unaffectedTypes")).toMatchObject({ status: "recipe", recipeValues: { creatureTypes: ["undead", "construct"] } });
    const fail = readText({ text: "Rust Gale. Each creature in a 15-foot cone must make a Constitution saving throw. Constructs automatically fail this saving throw. The spell has no effect on oozes." });
    expect(one(fail, "saveByCreatureType").recipeValues).toEqual({ creatureTypes: ["construct"], saveMode: "autoFail" });
    expect(one(fail, "unaffectedTypes").recipeValues).toEqual({ creatureTypes: ["ooze"] });
  });

  it("what the engine cannot do is said, never silent: self obscurement, light, the scene", () => {
    expect(one(r, "obscuredSelf")).toMatchObject({ status: "manual", reason: "engineCannot" });
    expect(one(r, "lightChange")).toMatchObject({ status: "manual", reason: "engineCannot" });
    expect(one(r, "activeEffect")).toMatchObject({ status: "native", values: { what: "resistance" } });
    const t = readText({ text: TIDE });
    expect(one(t, "sceneEffect")).toMatchObject({ status: "manual", reason: "engineCannot" });
  });

  it("an area given as box dimensions is read as the nearest dnd5e area, as a guess", () => {
    const t = readText({ text: TIDE });
    expect(t.name.value).toBe("Brine Crash");
    expect(one(t, "area")).toMatchObject({ confidence: "guess", values: { shape: "line", size: 30, width: 10, height: 10, fit: "nearest" } });
    expect(one(t, "outcomeStatus").values).toMatchObject({ on: "failedSave", status: "prone" });
    expect(one(t, "saveHalf")).toBeTruthy();
  });
});

describe("text reader: one status per rule sentence", () => {
  it("every sentence with a rule word has exactly one known status", () => {
    for ( const text of [BRAMBLE, TIDE] ) {
      const r = readText({ text });
      for ( const s of r.sentences ) expect(MECHANIC_STATUSES).toContain(s.status);
      for ( const m of r.mechanics ) {
        expect(["recipe", "native", "manual"]).toContain(m.status);
        if ( m.status === "manual" ) expect(MANUAL_REASONS).toContain(m.reason);
      }
      // No rule sentence of the body is left without a status.
      const body = r.text.slice(r.body.start, r.body.end);
      const covered = r.sentences.map(s => s.fragment);
      for ( const sentence of body.split(/(?<=\.)\s+/) ) {
        if ( /damage|saving throw|affected|light|obscured|flames|resistance/i.test(sentence) ) expect(covered).toContain(sentence);
      }
    }
    expect(readText({ text: BRAMBLE }).sentences.map(s => s.status)).toEqual(["recipe", "manual", "native", "recipe", "recipe", "manual"]);
  });

  it("a damage statement no longer hides a rule word left beside it", () => {
    const r = readText({ text: "Ash Veil. A creature that sees you takes 1d4 fire damage and can't take Reactions until the start of its next turn somehow differently." });
    expect(r.sentences.some(s => ["recipe", "unread", "manual"].includes(s.status))).toBe(true);
    const lost = readText({ text: "Ash Veil. Ashes swirl, dealing 1d4 fire damage to whoever stands in Dim Light nearby." });
    expect(lost.sentences.at(-1).status).not.toBe("native");
  });

  it("every mechanic kind has its label in the lang files, and the new recipes build valid content", () => {
    const en = JSON.parse(readFileSync(new URL("../module/lang/en.json", import.meta.url), "utf8"));
    const fr = JSON.parse(readFileSync(new URL("../module/lang/fr.json", import.meta.url), "utf8"));
    for ( const kind of BRICK_KINDS ) {
      expect(en[`DND5ECOMBAT.Lecture.Mecanique.${kind}`], kind).toBeTruthy();
      expect(fr[`DND5ECOMBAT.Lecture.Mecanique.${kind}`], kind).toBeTruthy();
    }
    const { entry, errors } = buildEntry([
      { type: "targetTypes", values: { creatureTypes: ["humanoid", "plant"] } },
      { type: "unaffectedTypes", values: { creatureTypes: ["undead", "construct"] } },
      { type: "casterMark", values: {} },
      { type: "retaliation", values: { formula: "2d8", damageType: "piercing", carrier: "effect", meleeOnly: false, condition: [{ fact: "target.within", arg: { distance: 5, units: "ft" } }] } }
    ], { identifier: "bramble-ward" });
    expect(errors).toEqual([]);
    expect(entry.targets).toEqual({ types: ["humanoid", "plant"], unaffectedIf: { any: [{ "target.creatureType": "undead" }, { "target.creatureType": "construct" }] } });
    expect(entry.trace).toBe(true);
    const source = readFileSync(new URL("../module/scripts/adapter/engine/facts.mjs", import.meta.url), "utf8");
    const facts = Object.fromEntries(Array.from(source.matchAll(/^\s+"([a-z]+\.[A-Za-z]+)":/gm), m => [m[1], true]));
    expect(validateEntry(entry, { facts })).toEqual([]);
    expect(RECIPES.unaffectedTypes.unique).toBe(true);
  });
});
