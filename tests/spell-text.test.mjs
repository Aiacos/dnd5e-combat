import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { readText, READING_VERSION, RULES_LANGUAGE } from "../module/scripts/core/text/spell-text.mjs";
import { BRICKS, brickFor, declaredIn } from "../module/scripts/core/text/bricks.mjs";
import { normalizeText, detectLanguage, detectDamage, detectMarkup, fingerprint, sentencesOf } from "../module/scripts/core/text/normalize.mjs";
import { readHeader, detectNature } from "../module/scripts/core/text/header.mjs";
import { keyOf, toFeet } from "../module/scripts/core/text/lexicon.mjs";
import { readingVerdict, READING_STATUSES } from "../module/scripts/core/content/reading.mjs";
import { verdictFrom } from "../module/scripts/core/content/verdict.mjs";
import { RECIPES, buildEntry } from "../module/scripts/core/content/recipes.mjs";
import { ENTRY_KEYS, validateEntry } from "../module/scripts/core/content/content.mjs";

/**
 * The on-demand text reader (core/text/spell-text.mjs). Texts: SRD 5.2 spells as the dnd5e system ships them (tests/fixtures,
 * CC-BY-4.0, attribution in its README) and texts invented here. Nothing from a book outside an open licence.
 */
const SRD = JSON.parse(readFileSync(new URL("./fixtures/srd-spells.json", import.meta.url), "utf8"));
const read = (id, extra={}) => readText({ html: SRD[id].html, activities: SRD[id].activities, effects: SRD[id].effects, ...extra });
const kinds = (r, filter=() => true) => r.mechanics.filter(filter).map(m => m.kind);
const one = (r, kind) => r.mechanics.find(m => m.kind === kind);

/** The plain text a GM would copy from a page: a header by labels, then the description. */
function pasted(id, { level, school, classes="Wizard" }) {
  const s = SRD[id];
  const body = normalizeText(s.html).text;
  const head = level ? `Level ${level} ${school} (${classes})` : `${school} Cantrip (${classes})`;
  const range = s.range.units === "ft" ? `${s.range.value} feet` : (s.range.units === "self" ? "Self" : "Touch");
  const duration = s.properties.includes("concentration") ? `Concentration, up to ${s.duration.value} ${s.duration.units}` : (s.duration.units === "inst" ? "Instantaneous" : `${s.duration.value} ${s.duration.units}`);
  const components = [s.properties.includes("vocal") ? "V" : null, s.properties.includes("somatic") ? "S" : null, s.properties.includes("material") ? `M (${s.materials})` : null].filter(Boolean).join(", ");
  return `${s.name}\n${head}\nCasting Time: ${s.activation.type === "bonus" ? "Bonus Action" : "Action"}\nRange: ${range}\nComponents: ${components}\nDuration: ${duration}\n${body}`;
}

/** A text as a PDF copy leaves it: lines cut every `width` characters, long words hyphenated, ligatures, typographic signs. */
function damaged(text, width=42) {
  const typographic = text.replace(/fi/g, "ﬁ").replace(/fl/g, "ﬂ").replace(/'/g, "’").replace(/ - /g, " — ").replace(/(\d)-(\d)/g, "$1–$2");
  return typographic.split("\n").map(paragraph => {
    const lines = [];
    let line = "";
    for ( const word of paragraph.split(" ") ) {
      if ( (line.length + word.length + 1) <= width ) { line = line ? `${line} ${word}` : word; continue; }
      // A long plain word is cut with a hyphen at the end of the line.
      const room = width - line.length - 2;
      if ( (word.length >= 9) && (room >= 4) && /^[a-z]+[.,]?$/.test(word) ) {
        lines.push(`${line} ${word.slice(0, room)}-`);
        line = word.slice(room);
      } else { lines.push(line); line = word; }
    }
    lines.push(line);
    return lines.join("\n");
  }).join("\n").replace(/ /g, (m, i) => (i % 17 === 0) ? " " : m);
}

describe("text cleaning", () => {
  it("resolves HTML, entities and dnd5e enrichers into the words of the rendered sheet", () => {
    const { text, markup } = normalizeText("<p>The target must succeed on a [[/save ability=wis]] saving throw or have the &amp;Reference[paralyzed apply=false] condition, taking [[/damage 2d8 type=thunder]] damage in &Reference[difficultterrain].</p><p>See @UUID[Compendium.x.y.Item.z]{Some Spell}.</p>");
    expect(text).toBe("The target must succeed on a Wisdom saving throw or have the Paralyzed condition, taking 2d8 Thunder damage in Difficult Terrain.\nSee Some Spell.");
    expect(markup).toEqual(["html", "enrichers"]);
  });

  it("resolves an importer's curly tags and Markdown", () => {
    expect(normalizeText("The target takes {@damage 2d6} fire damage and is {@condition prone|XYZ}. {@spell fireball|XYZ|Big Fire} (DC {@dc 15}).").text)
      .toBe("The target takes 2d6 fire damage and is prone. Big Fire (DC DC 15).");
    expect(detectMarkup("## Ember Lash\n**Casting Time:** 1 action")).toEqual(["markdown"]);
    expect(normalizeText("## Ember Lash\n\n**Casting Time:** 1 action\n\n- one\n- two").text).toBe("Ember Lash\nCasting Time: 1 action\none two");
    expect(detectMarkup("Plain words, nothing else.")).toEqual(["plain"]);
  });

  it("repairs what a PDF copy breaks: ligatures, dashes, cut words, non-breaking spaces", () => {
    const { text, repairs } = normalizeText("The crea-\nture takes ﬁre dam-\nage in a 30-\nfoot Cone — 5–6 on the die’s roll, −2 to AC.");
    expect(text).toBe("The creature takes fire damage in a 30-foot Cone - 5-6 on the die's roll, -2 to AC.");
    expect(repairs.ligatures).toBe(1);
    expect(repairs.hyphenations).toBe(2);
  });

  it("drops the French space before a colon, so labels read alike in both languages", () => {
    expect(normalizeText("Portée : 9 m").text).toBe("Portée: 9 m");
  });

  it("a fingerprint ignores case, spacing, punctuation and markup, and changes with a word", () => {
    const a = fingerprint(normalizeText("<p>The target takes <strong>2d6</strong> Fire damage.</p>").text);
    expect(a).toMatch(/^t1:[0-9a-f]{16}$/);
    expect(fingerprint(normalizeText("the target   takes 2d6 fire damage").text)).toBe(a);
    expect(fingerprint(normalizeText("The target takes 3d6 Fire damage.").text)).not.toBe(a);
    expect(fingerprint("")).toBe("");
  });

  it("tells English from French, and takes a hint only when the text does not decide", () => {
    expect(detectLanguage("The target must succeed on a Wisdom saving throw or take the damage.").language).toBe("en");
    expect(detectLanguage("La cible doit réussir un jet de sauvegarde de Sagesse ou subir les dégâts.").language).toBe("fr");
    expect(detectLanguage("Zap.", "fr")).toMatchObject({ language: "fr", detected: "unknown", hinted: "fr", sure: false });
    expect(detectLanguage("The target takes the damage of the spell.", "fr").language).toBe("en");
  });

  it("cuts sentences without cutting on an abbreviation", () => {
    expect(sentencesOf("It moves 30 ft. toward you. Then it stops.").map(s => s.text)).toEqual(["It moves 30 ft. toward you.", "Then it stops."]);
  });
});

describe("lexicon", () => {
  it("gives dnd5e's keys for English and French rule terms", () => {
    expect(keyOf("ability", "Sagesse")).toBe("wis");
    expect(keyOf("damageType", "tranchants")).toBe("slashing");
    expect(keyOf("condition", "À terre")).toBe("prone");
    expect(keyOf("school", "Évocation")).toBe("evo");
    expect(keyOf("ability", "Wisdom", "fr")).toBe(null);
  });

  it("converts metres the way the game's French books round them", () => {
    expect(toFeet("1,50", "m")).toEqual({ feet: 5, converted: true });
    expect(toFeet("9", "m")).toEqual({ feet: 30, converted: true });
    expect(toFeet("45", "mètres")).toEqual({ feet: 150, converted: true });
    expect(toFeet(60, "feet")).toEqual({ feet: 60, converted: false });
  });
});

describe("header, located by labels", () => {
  it("reads a 2024-style spell header", () => {
    const h = readHeader(pasted("fireball", { level: 3, school: "Evocation", classes: "Sorcerer, Wizard" }));
    expect(h.nature).toBe("spell");
    expect(h.name.value).toBe("Fireball");
    expect(h.fields.level.value).toBe(3);
    expect(h.fields.school.value).toBe("evo");
    expect(h.fields.activation).toMatchObject({ type: "action", confidence: "exact" });
    expect(h.fields.range).toMatchObject({ units: "ft", value: 150, converted: false });
    expect(h.fields.components).toMatchObject({ vocal: true, somatic: true, material: true, materials: "a ball of bat guano and sulfur" });
    expect(h.fields.duration).toMatchObject({ units: "inst", concentration: false });
    expect(h.body.text.startsWith("A bright streak flashes")).toBe(true);
  });

  it("reads the same header when every line break is gone, or falls anywhere", () => {
    const text = pasted("hold-person", { level: 2, school: "Enchantment" });
    const flat = readHeader(normalizeText(text.replace(/\n/g, " ")).text);
    expect(flat.fields.level.value).toBe(2);
    expect(flat.fields.duration).toMatchObject({ units: "minute", value: 1, concentration: true });
    expect(flat.fields.concentration.value).toBe(true);
    expect(flat.body.text.startsWith("Choose a Humanoid")).toBe(true);
    const cut = readHeader(normalizeText(damaged(text, 30)).text);
    expect(cut.fields.range).toMatchObject({ units: "ft", value: 60 });
    expect(cut.fields.components.material).toBe(true);
    expect(cut.body.text.startsWith("Choose a Humanoid")).toBe(true);
  });

  it("reads the older header form, a cantrip, a ritual and a reaction", () => {
    const old = readHeader("Ember Lash\n3rd-level evocation (ritual)\nCasting Time: 1 action\nRange: Self (15-foot cone)\nComponents: V, S\nDuration: Instantaneous\nA lash of embers.");
    expect(old.fields).toMatchObject({ level: { value: 3 }, school: { value: "evo" }, ritual: { value: true }, range: { units: "self", area: "15-foot cone" } });
    const cantrip = readHeader(pasted("fire-bolt", { level: 0, school: "Evocation" }));
    expect(cantrip.fields.level.value).toBe(0);
    const reaction = readHeader("Ember Ward\nLevel 1 Abjuration\nCasting Time: Reaction, which you take when you are hit by an attack roll\nRange: Self\nComponents: V\nDuration: 1 round\nEmbers shield you.");
    expect(reaction.fields.activation).toMatchObject({ type: "reaction", condition: "which you take when you are hit by an attack roll" });
  });

  it("reads a French header and converts metres to feet", () => {
    const h = readHeader(normalizeText("Fouet de braise\nÉvocation de niveau 2 (Magicien)\nTemps d'incantation : action bonus\nPortée : 9 m\nComposantes : V, S, M (une pincée de cendre)\nDurée : Concentration, jusqu'à 1 minute\nUne lanière de braise fouette la cible.").text);
    expect(h.name.value).toBe("Fouet de braise");
    expect(h.fields).toMatchObject({ level: { value: 2 }, school: { value: "evo" }, activation: { type: "bonus" }, range: { units: "ft", value: 30, converted: true },
      components: { vocal: true, somatic: true, material: true, materials: "une pincée de cendre" }, duration: { units: "minute", value: 1, concentration: true } });
    expect(h.body.text).toBe("Une lanière de braise fouette la cible.");
  });

  it("reads a magic item's header, its charges and how they come back", () => {
    const h = readHeader("Cinder Ring\nRing, Rare (Requires Attunement)\nThis ring has 6 charges. It regains 1d4 + 1 expended charges daily at dawn. While wearing it, you have Resistance to Fire damage.");
    expect(h.nature).toBe("equipment");
    expect(h.name.value).toBe("Cinder Ring");
    expect(h.fields).toMatchObject({ category: { value: "ring" }, rarity: { value: "rare" }, attunement: { value: true }, charges: { value: 6 }, recharge: { formula: "1d4+1", period: "dawn" } });
    const fr = readHeader("Anneau de cendre\nAnneau, très rare (harmonisation requise)\nCet anneau possède 3 charges.");
    expect(fr.fields).toMatchObject({ category: { value: "ring" }, rarity: { value: "veryRare" }, attunement: { value: true }, charges: { value: 3 } });
    expect(readHeader("Ember Blade\nWeapon (Longsword), Uncommon\nA warm blade.").fields).toMatchObject({ category: { value: "weapon", base: "Longsword" }, rarity: { value: "uncommon" }, attunement: { value: false } });
  });

  it("a text with no header is a feature, and says it is not sure; a stat block is recognized and left alone", () => {
    expect(detectNature("Ember Step. As a Bonus Action, you teleport up to 30 feet to an unoccupied space you can see.")).toEqual({ nature: "feat", sure: false });
    expect(readHeader("Ember Step. As a Bonus Action, you teleport up to 30 feet to an unoccupied space you can see.").name).toMatchObject({ value: "Ember Step", confidence: "guess" });
    expect(detectNature("Cinder Hound\nMedium Elemental, Neutral\nAC 13 Initiative +2 (12)\nHP 22 (4d8 + 4)\nSpeed 40 ft.").nature).toBe("creature");
    const r = readText({ text: "Cinder Hound\nMedium Elemental, Neutral\nAC 13 Initiative +2 (12)\nHP 22 (4d8 + 4)\nBite. Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Fire damage. The target is pushed 10 feet away from the hound." });
    expect(r.nature).toBe("creature");
    expect(r.warnings.map(w => w.code)).toContain("creatureNotRead");
    expect(kinds(r, m => m.support !== "native")).toEqual([]);
  });
});

describe("damaged copies are reported, not guessed", () => {
  it("two columns mixed: header labels twice", () => {
    const a = pasted("fireball", { level: 3, school: "Evocation" }).split("\n");
    const b = pasted("hold-person", { level: 2, school: "Enchantment" }).split("\n");
    const mixed = a.flatMap((line, i) => [line, b[i] ?? ""]).join("\n");
    const codes = readText({ text: mixed }).warnings.map(w => w.code);
    expect(codes).toContain("duplicateLabels");
  });

  it("two columns mixed in the description: sentences that start in the middle", () => {
    const lines = text => damaged(normalizeText(text).text, 46).split("\n");
    const a = lines(SRD.thunderwave.html), b = lines(SRD.web.html);
    const mixed = a.flatMap((line, i) => [line, b[i] ?? ""]).join("\n");
    const found = detectDamage(normalizeText(mixed).text);
    expect(found.map(w => w.code)).toContain("brokenSentences");
    expect(detectDamage(normalizeText(damaged(normalizeText(SRD.thunderwave.html).text)).text)).toEqual([]);
  });

  it("a text that stops in the middle of a sentence", () => {
    const whole = normalizeText(SRD.fireball.html).text;
    expect(detectDamage(whole.slice(0, 180)).map(w => w.code)).toEqual(["unfinished"]);
    expect(detectDamage(whole)).toEqual([]);
  });
});

describe("mechanics read in SRD spells", () => {
  it("Hold Person: who can be targeted, the save repeated at the end of each turn — and the condition the data already applies", () => {
    const r = read("hold-person");
    expect(r.version).toBe(READING_VERSION);
    expect(r.language).toMatchObject({ language: "en", rules: RULES_LANGUAGE, rulesRead: true });
    expect(one(r, "repeatSave")).toMatchObject({ values: { on: "endOfTurn" }, confidence: "exact", support: "recipe", recipe: "repeatSave", recipeValues: { moments: ["endOfTurn"] }, covered: null });
    expect(one(r, "repeatSave").fragment).toBe("At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.");
    expect(r.text.slice(one(r, "repeatSave").start, one(r, "repeatSave").end)).toBe(one(r, "repeatSave").fragment);
    expect(one(r, "targetTypes").values).toEqual({ types: ["humanoid"] });
    // Lorenzo's guard: the Paralyzed effect is on the save activity — dnd5e applies it, no rule is proposed for it.
    expect(one(r, "outcomeStatus")).toMatchObject({ values: { on: "failedSave", status: "paralyzed" }, covered: { by: "data", reason: "activityEffect" } });
    // "You can target one additional Humanoid for each spell slot level above 2": one more target per step, from one.
    expect(one(r, "upcast")).toMatchObject({ values: { what: "count", noun: "target", step: 1, base: 1, above: 2 }, confidence: "exact" });
    expect(kinds(r)).not.toContain("upcastOther");
    expect(r.unread).toEqual([]);
  });

  it("the same condition is proposed when the item's data does not apply it", () => {
    const bare = readText({ html: SRD["hold-person"].html, activities: SRD["hold-person"].activities.map(a => ({ ...a, effects: [] })), effects: [] });
    expect(one(bare, "outcomeStatus")).toMatchObject({ covered: null, support: "recipe", recipeValues: { on: "failedSave", status: "paralyzed" }, confidence: "exact" });
  });

  it("Thunderwave: pushed on a failed save; the damage, the area and the half damage are data", () => {
    const r = read("thunderwave");
    expect(one(r, "forcedMove")).toMatchObject({ values: { on: "failedSave", mode: "push", distance: 10, units: "ft" }, confidence: "exact", recipe: "forcedMove" });
    expect(one(r, "area").values).toEqual({ shape: "cube", size: 15, units: "ft" });
    expect(one(r, "damage").values).toEqual({ formula: "2d8", type: "thunder" });
    expect(one(r, "saveHalf").covered).toEqual({ by: "data", reason: "activity" });
    expect(one(r, "upcast").values).toEqual({ what: "damage", formula: "1d8", above: 1 });
    // "unsecured objects … are pushed 10 feet": about objects, not a second push.
    expect(kinds(r).filter(k => k === "forcedMove")).toHaveLength(1);
  });

  it("zones that last: Moonbeam (enter, end of turn), Web (enter, start of turn), Gust of Wind (end of turn, guessed)", () => {
    expect(one(read("moonbeam"), "lastingZone")).toMatchObject({ values: { moments: ["enter", "turnEnd"] }, confidence: "exact" });
    expect(one(read("web"), "lastingZone")).toMatchObject({ values: { moments: ["enter", "turnStart"] }, confidence: "exact" });
    expect(one(read("gust-of-wind"), "lastingZone")).toMatchObject({ values: { moments: ["turnEnd"] }, confidence: "guess" });
    expect(one(read("moonbeam"), "movableZone")).toMatchObject({ support: "engine", key: "movable", recipe: null });
    expect(one(read("web"), "difficultTerrain")).toMatchObject({ support: "recipe", recipe: "difficultTerrain" });
  });

  it("endings: Sleep (second save, ends on damage), Hypnotic Pattern, Hideous Laughter (end of turn and on damage)", () => {
    const sleep = read("sleep");
    expect(one(sleep, "repeatSaveOnce")).toMatchObject({ values: { on: "endOfTurn", status: "unconscious" }, support: "engine" });
    expect(kinds(sleep).filter(k => k === "repeatSaveOnce")).toHaveLength(1);
    expect(one(sleep, "endsOnDamage")).toMatchObject({ confidence: "exact", recipe: "endsOnDamage" });
    expect(one(sleep, "actionEnds").values).toEqual({ by: "other" });
    expect(one(read("hypnotic-pattern"), "endsOnDamage").confidence).toBe("exact");
    expect(read("hideous-laughter").mechanics.filter(m => m.kind === "repeatSave").map(m => m.values.on)).toEqual(["endOfTurn", "isDamaged"]);
  });

  it("Misty Step, Searing Smite, Slow, Acid Arrow, Cure Wounds, Fire Bolt", () => {
    expect(one(read("misty-step"), "teleport")).toMatchObject({ values: { distance: 30, units: "ft" }, confidence: "exact", recipe: "teleport" });
    expect(one(read("searing-smite"), "turnDamage").values).toEqual({ on: "startOfTurn", formula: "1d6", damageType: "fire" });
    expect(read("slow").mechanics.filter(m => m.kind === "restrictions").flatMap(m => m.values.restrictions)).toEqual(["noReactions", "actionOrBonus"]);
    expect(one(read("acid-arrow"), "halfOnMiss").key).toBe("halfOnMiss");
    expect(one(read("cure-wounds"), "healing").values).toEqual({ formula: "2d8", modifier: true });
    expect(one(read("fire-bolt"), "cantripScaling").values).toEqual({ formula: "1d10" });
    expect(one(read("fire-bolt"), "attack").values).toEqual({ range: "ranged", spell: true });
  });

  it("what has no brick is named, never turned into one; what was not understood is listed", () => {
    const gust = read("gust-of-wind");
    expect(one(gust, "laterTurnsAction")).toMatchObject({ support: "none", key: null, recipe: null, recipeValues: null });
    const lash = readText({ html: "<p>The target takes 2d6 Fire damage if it willingly moves before the start of your next turn. Its shadow also turns blue while it can't sing.</p>" });
    // §594: the willing move has its brick now — the recipe, with the damage left for the GM when the reader did not take it.
    expect(one(lash, "willinglyMoves")).toMatchObject({ support: "recipe", recipe: "moveDamage" });
    expect(lash.unread.map(u => u.fragment)).toEqual(["Its shadow also turns blue while it can't sing."]);
  });

  it("a damaged copy of a pasted spell reads like the clean one", () => {
    for ( const [id, head] of [["hold-person", { level: 2, school: "Enchantment" }], ["thunderwave", { level: 1, school: "Evocation" }], ["moonbeam", { level: 2, school: "Evocation" }],
      ["web", { level: 2, school: "Conjuration" }], ["sleep", { level: 1, school: "Enchantment" }], ["searing-smite", { level: 1, school: "Evocation" }]] ) {
      const clean = readText({ text: pasted(id, head) });
      const broken = readText({ text: damaged(pasted(id, head)) });
      const shape = r => r.mechanics.map(m => [m.kind, m.values, m.confidence]);
      expect(shape(broken), id).toEqual(shape(clean));
      expect(broken.fingerprint, id).toBe(clean.fingerprint);
      expect(broken.header.level.value, id).toBe(head.level);
      expect(broken.repairs.lineBreaks, id).toBeGreaterThan(5);
    }
  });

  it("a pasted text and the item's own description have the same fingerprint: the header is not part of it", () => {
    expect(readText({ text: pasted("fireball", { level: 3, school: "Evocation" }) }).fingerprint).toBe(normalizeTextFingerprint(SRD.fireball.html));
  });
});

const normalizeTextFingerprint = html => fingerprint(normalizeText(html).text);

describe("French: data statements are read, rules are not, and the reading says so", () => {
  const text = "Fouet de braise\nÉvocation de niveau 2\nTemps d'incantation : action\nPortée : 18 m\nComposantes : V, S\nDurée : instantanée\n"
    + "Chaque créature dans une sphère de 6 m de rayon doit réussir un jet de sauvegarde de Dextérité. Elle subit 3d6 dégâts de feu en cas d'échec, ou la moitié de ces dégâts en cas de réussite. "
    + "En cas d'échec, la cible est repoussée de 3 m.";
  it("reads the save, the damage and the area, converts the metres, and proposes no rule", () => {
    const r = readText({ text });
    expect(r.language).toMatchObject({ language: "fr", rules: "en", rulesRead: false });
    expect(r.warnings.map(w => w.code)).toEqual(expect.arrayContaining(["rulesEnglishOnly", "metresConverted"]));
    expect(one(r, "save").values).toEqual({ ability: "dex" });
    expect(one(r, "damage").values).toEqual({ formula: "3d6", type: "fire" });
    expect(one(r, "area").values).toEqual({ shape: "sphere", size: 20, units: "ft" });
    expect(one(r, "saveHalf")).toBeTruthy();
    expect(r.header.range).toMatchObject({ units: "ft", value: 60, converted: true });
    expect(kinds(r, m => m.support !== "native")).toEqual([]);
    expect(r.unread).toEqual([]);
  });
});

describe("from a mechanic to a brick, through the catalogue as it is", () => {
  it("every schema key the table names exists, and every recipe it names that the catalogue has builds a valid entry", () => {
    for ( const [kind, line] of Object.entries(BRICKS) ) {
      for ( const key of [line.key ?? []].flat() ) expect(ENTRY_KEYS, kind).toContain(key);
      if ( line.native ) expect(line.key, kind).toBeUndefined();
    }
    const samples = [read("hold-person"), read("thunderwave"), read("moonbeam"), read("sleep"), read("misty-step")].flatMap(r => r.mechanics)
      .filter(m => (m.support === "recipe") && !m.missing.length);
    expect(samples.length).toBeGreaterThan(5);
    for ( const m of samples ) {
      const { entry, errors } = buildEntry([{ type: m.recipe, values: m.recipeValues }], { identifier: "ember-lash" });
      expect(errors, m.kind).toEqual([]);
      expect(validateEntry(entry), m.kind).toEqual([]);
      expect(declaredIn(m.kind, m.values, entry), m.kind).toBe(true);
    }
  });

  it("a mechanic whose recipe the catalogue does not have is \"engine\": the engine can do it, a tool cannot write it yet", () => {
    const without = Object.fromEntries(Object.entries(RECIPES).filter(([id]) => id !== "repeatSave"));
    expect(one(read("hold-person", { recipes: without }), "repeatSave")).toMatchObject({ support: "engine", key: "triggers", recipe: null, recipeValues: null });
  });

  it("adding a recipe to the catalogue is enough: the same reading becomes a proposal", () => {
    const turnDamage = { keys: ["triggers"], fields: [{ key: "on", kind: "choice", required: true }, { key: "formula", kind: "formula", required: true }, { key: "damageType", kind: "damageType", required: true }] };
    const before = one(read("searing-smite", { recipes: Object.fromEntries(Object.entries(RECIPES).filter(([id]) => id !== "turnDamage")) }), "turnDamage");
    expect(before.support).toBe("engine");
    const after = one(read("searing-smite", { recipes: { ...RECIPES, turnDamage } }), "turnDamage");
    expect(after).toMatchObject({ support: "recipe", recipe: "turnDamage", recipeValues: { on: "startOfTurn", formula: "1d6", damageType: "fire" }, missing: [] });
  });

  it("only the fields the recipe declares today are filled; a required one the text does not give makes the reading a guess", () => {
    const narrow = { ...RECIPES, forcedMove: { keys: ["triggers"], fields: [{ key: "on", kind: "choice", required: true }, { key: "distance", kind: "number", required: true }, { key: "angle", kind: "number", required: true }] } };
    const m = one(read("thunderwave", { recipes: narrow }), "forcedMove");
    expect(m.recipeValues).toEqual({ on: "failedSave", distance: 10 });
    expect(m.missing).toEqual(["angle"]);
    expect(m.confidence).toBe("guess");
    expect(brickFor("unknownKind", {}, RECIPES)).toEqual({ support: "none", key: null, recipe: null, values: null, missing: [] });
  });
});

describe("what the text asks for and no layer covers", () => {
  const shipped = { triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave" }] }], targets: { types: ["humanoid"] } };

  it("a rule the engine already reads is covered, and says by what", () => {
    const r = read("hold-person", { entry: shipped });
    expect(one(r, "repeatSave").covered).toEqual({ by: "rules", reason: "declared" });
    expect(one(r, "targetTypes").covered).toEqual({ by: "rules", reason: "declared" });
    const verdict = verdictFrom({ identifier: { id: "hold-person", from: "item" }, layers: [{ layer: "shipped", entry: shipped }], activities: ["save"], effects: 1 });
    const view = readingVerdict(verdict, r);
    expect(view.status).toBe("automated");
    expect(view.proposals).toEqual([]);
    expect(view.covered.map(m => m.kind)).toEqual(expect.arrayContaining(["repeatSave", "targetTypes", "outcomeStatus", "save"]));
  });

  it("the same spell under an identifier no rule knows is partly automated: data resolves the save, the text asks for more", () => {
    const r = read("hold-person");
    const verdict = verdictFrom({ identifier: { id: "ember-hold", from: "item" }, layers: [], activities: ["save"], effects: 1 });
    expect(verdict.status).toBe("data");
    const view = readingVerdict(verdict, r);
    expect(READING_STATUSES).toContain(view.status);
    expect(view.status).toBe("partial");
    expect(view.proposals.map(m => m.kind)).toContain("repeatSave");
    expect(view.fingerprint).toBe(r.fingerprint);
  });

  it("no data, no rule, and the text asks for something: not automated; an empty text: nothing read", () => {
    const r = readText({ html: "<p>You teleport up to 30 feet to an unoccupied space you can see.</p>" });
    expect(readingVerdict(verdictFrom({ identifier: { id: null, from: null } }), r).status).toBe("notAutomated");
    expect(readingVerdict(verdictFrom({ identifier: { id: null, from: null } }), readText({ html: "" })).status).toBe("nothingRead");
    expect(readingVerdict(null, null)).toMatchObject({ status: "nothingRead", proposals: [], unread: [], fingerprint: "" });
  });
});

describe("a rule that differs from the text does not cover it", () => {
  it("a push of another distance is proposed again", () => {
    const html = SRD.thunderwave.html.replaceAll("10 feet away", "20 feet away");
    const entry = { triggers: [{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }] }] };
    const changed = readText({ html, activities: SRD.thunderwave.activities, effects: SRD.thunderwave.effects, entry });
    expect(one(changed, "forcedMove")).toMatchObject({ values: { distance: 20 }, covered: null });
    expect(one(read("thunderwave", { entry }), "forcedMove").covered).toEqual({ by: "rules", reason: "declared" });
  });
});

describe("readers for the recipes of the 2026-11-30 catalogue (invented texts)", () => {
  const ask = sentence => readText({ html: `<p>${sentence}</p>` }).mechanics.filter(m => m.support !== "native");

  it("ends conditions: one the user picks, or all of them", () => {
    const [one] = ask("You touch a creature and end one condition on it: Blinded, Deafened, or Poisoned.");
    expect(one).toMatchObject({ kind: "cures", values: { statuses: ["blinded", "deafened", "poisoned"], cureMode: "oneOf" }, confidence: "exact", support: "recipe", recipe: "cures" });
    const [all] = ask("The ember salve ends the Blinded and Poisoned conditions on the target.");
    expect(all).toMatchObject({ kind: "cures", values: { statuses: ["blinded", "poisoned"], cureMode: "allOf" }, recipeValues: { statuses: ["blinded", "poisoned"], cureMode: "allOf" } });
  });

  it("ignores Resistance, ignores cover, regains Hit Points from the damage, no Opportunity Attacks", () => {
    expect(ask("Fire damage you deal with this spell ignores Resistance to Fire damage.")[0]).toMatchObject({ kind: "ignoresResistance", recipeValues: { damageTypes: ["fire"] }, confidence: "exact" });
    expect(ask("Your attack rolls with the lash ignore Half Cover and Three-Quarters Cover.")[0]).toMatchObject({ kind: "ignoreCover", recipeValues: { roll: "attackRoll", cover: "anyPartial" }, confidence: "exact" });
    expect(ask("You regain Hit Points equal to half the amount of Necrotic damage dealt.")[0]).toMatchObject({ kind: "lifesteal", recipeValues: { percent: 50, damageType: "necrotic" }, confidence: "exact" });
    expect(ask("Until the spell ends, your movement doesn't provoke Opportunity Attacks.")[0]).toMatchObject({ kind: "noOpportunity", recipeValues: { situation: "whileEffect" }, confidence: "guess" });
  });

  it("each builds an entry the engine accepts, and is then covered by it", () => {
    const sentences = ["You touch a creature and end one condition on it: Blinded, Deafened, or Poisoned.", "Fire damage you deal with this spell ignores Resistance to Fire damage.",
      "Your attack rolls with the lash ignore Half Cover and Three-Quarters Cover.", "You regain Hit Points equal to half the amount of Necrotic damage dealt.",
      "Until the spell ends, your movement doesn't provoke Opportunity Attacks."];
    for ( const sentence of sentences ) {
      const [m] = ask(sentence);
      const { entry, errors } = buildEntry([{ type: m.recipe, values: m.recipeValues }], { identifier: "ember-lash" });
      expect(errors, m.kind).toEqual([]);
      expect(validateEntry(entry), m.kind).toEqual([]);
      expect(readText({ html: `<p>${sentence}</p>`, entry }).mechanics.find(x => x.kind === m.kind).covered, m.kind).toEqual({ by: "rules", reason: "declared" });
    }
  });
});

describe("a negative sentence is not a cure", () => {
  it("can't end, doesn't end", () => {
    expect(readText({ html: "<p>It laughs and it can't end the Prone condition on itself.</p>" }).mechanics.filter(m => m.kind === "cures")).toEqual([]);
    expect(readText({ html: "<p>Resting doesn't end the Poisoned condition on the target.</p>" }).mechanics.filter(m => m.kind === "cures")).toEqual([]);
  });
});

describe("a cantrip copied from a web tool (invented text, the same shape)", () => {
  const TEXT = ["Ember Rebuke", "level 0 - evocation", "Casting Time: 1 action", "Range: Self (5-foot radius)",
    "Components: V, M (a melee weapon worth at least 1 sp)", "Duration: 1 round",
    "You brandish the weapon used in the spell's casting and make a melee attack with it against one creature within 5 feet of you. On a hit, the target suffers the weapon attack's normal effects and then glows with cinders until the start of your next turn. If the target willingly moves 5 feet or more before then, the target takes 1d8 fire damage, and the spell ends.",
    "This spell's damage increases when you reach certain levels. At 5th level, the melee attack deals an extra 1d8 fire damage to the target on a hit, and the damage the target takes for moving increases to 2d8. Both damage rolls increase by 1d8 at 11th level (2d8 and 3d8) and again at 17th level (3d8 and 4d8)."
  ].join("\n");

  it("reads 'level 0 - evocation' as a cantrip of evocation, and the name alone", () => {
    const r = readText({ text: TEXT });
    expect(r).toMatchObject({ nature: "spell", natureSure: true, name: { value: "Ember Rebuke" } });
    expect(r.header).toMatchObject({ level: { value: 0 }, school: { value: "evo" }, range: { units: "self", area: "5-foot radius" }, duration: { units: "round", value: 1 },
      components: { vocal: true, somatic: false, material: true } });
    expect(readHeader("Ember Ward\nLevel 2, Abjuration\nCasting Time: Action\nRange: Self\nComponents: V\nDuration: 1 round\nEmbers.").fields.level.value).toBe(2);
  });

  it("an attack 'with it' is a weapon attack; the old cantrip scaling is scaling, not extra damage on every hit", () => {
    const r = readText({ text: TEXT });
    expect(one(r, "attack").values).toEqual({ range: "melee", spell: false, weapon: true });
    expect(one(r, "cantripScaling").values).toEqual({ formula: "1d8" });
    expect(r.mechanics.filter(m => m.kind === "bonusDamage")).toEqual([]);
    expect(r.unread).toEqual([]);
  });

  it("'willingly moves' is understood and said to have no brick", () => {
    expect(one(readText({ text: TEXT }), "willinglyMoves")).toMatchObject(RECIPES.moveDamage ? { support: "recipe", recipe: "moveDamage" } : { support: "none", key: null, recipe: null });
  });
});

describe("'willingly moves': the values a brick for it will need are read", () => {
  it("distance, damage, and that the effect then ends", () => {
    const r = readText({ html: "<p>On a hit, the target glows with cinders until the start of your next turn. If the target willingly moves 5 feet or more before then, the target takes 1d8 fire damage, and the spell ends.</p>" });
    expect(one(r, "willinglyMoves")).toMatchObject({ values: { distance: 5, units: "ft", formula: "1d8", damageType: "fire", ends: true }, confidence: "exact" });
  });
});

describe("a cantrip's rule damage grows with the caster's level", () => {
  it("1d8 with a cantrip scaling of 1d8 becomes (@scaling)d8; without cantrip scaling it stays 1d8", () => {
    const sentence = "If the target willingly moves 5 feet or more before then, the target takes 1d8 fire damage, and the spell ends.";
    const cantrip = readText({ html: `<p>${sentence}</p><p>Cantrip Upgrade. The damage increases by 1d8 when you reach levels 5 (2d8), 11 (3d8), and 17 (4d8).</p>` });
    expect(one(cantrip, "willinglyMoves").values.formula).toBe("(@scaling)d8");
    expect(one(readText({ html: `<p>${sentence}</p>` }), "willinglyMoves").values.formula).toBe("1d8");
  });
});
