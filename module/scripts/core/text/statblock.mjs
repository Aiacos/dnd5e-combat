/**
 * The stat-block reader: a creature stat block pasted as text (Monster Manual 2024 or 2014 layout, English or French, from a web
 * page, D&D Beyond or a PDF) read into values a tool can turn into dnd5e actor data — each with how sure the reading is and the
 * exact fragment it came from. Like the text reader of items (core/text/spell-text.mjs), it PROPOSES: nothing is applied, nothing
 * silently fixed. What does not add up (a to-hit bonus the abilities do not give, an average that is not the formula's, an entry
 * cut in the middle of a sentence, a label inside another entry: two page columns mixed) is reported in `warnings`.
 *
 * Method: clean the text (core/text/normalize.mjs, keeping one line per pasted line), find the labels (AC, HP, Speed, Skills…,
 * section headings, "Name. Text" entries) wherever they are — a copy with every value on its own line, a PDF copy with broken
 * lines and a one-line copy read the same —, then let small readers each read one value. Rules words come from the lexicon
 * (core/text/lexicon.mjs): abilities, damage types, conditions, sizes, creature types, skills, senses, languages — words, never
 * a book's text. Distances in metres are converted to feet the way French books round them (1,50 m = 5 ft) and said so.
 *
 * Pure: strings in, plain objects out.
 */

import { normalizeText, detectLanguage } from "./normalize.mjs";
import { alternation, keyOf, toFeet, LEXICON } from "./lexicon.mjs";
import { readSaves, readDamage, readAreas, readHalf } from "./statements.mjs";

/** Version of the result's shape. */
export const STATBLOCK_VERSION = 1;

/** The sections a stat block is cut into, in their usual order. */
export const SECTION_KINDS = Object.freeze(["traits", "actions", "bonus", "reactions", "legendary", "lair"]);

/** Warning codes (`warnings[].code`). */
export const STATBLOCK_WARNINGS = Object.freeze([
  "noHeader", "abilityMod", "hpAverage", "toHit", "damageBonus", "saveBonus", "skillBonus", "passivePerception",
  "cutEntry", "labelInEntry", "duplicateEntry", "metresConverted", "repaired", "unknownWords"
]);

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const ABBR = {
  str: ["STR", "Str", "Strength", "FOR", "For", "Force"], dex: ["DEX", "Dex", "Dexterity", "Dextérité"],
  con: ["CON", "Con", "Constitution"], int: ["INT", "Int", "Intelligence"], wis: ["WIS", "Wis", "Wisdom", "SAG", "Sag", "Sagesse"],
  cha: ["CHA", "Cha", "Charisma", "Charisme"]
};
const abbrKey = word => ABILITY_KEYS.find(k => ABBR[k].includes(word)) ?? keyOf("ability", word);
const ABBR_ALT = `(?:${Object.values(ABBR).flat().sort((a, b) => b.length - a.length).join("|")})`;

const SIGNED = String.raw`[+-]\s?\d+`;
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:ft\.?|feet|foot|m\b|mètres?|metres?)`;
const FR_SIZE = { tp: "tiny", p: "sm", m: "med", g: "lg", tg: "huge", gig: "grg" };
const CR_PB = cr => (cr >= 29 ? 9 : cr >= 25 ? 8 : cr >= 21 ? 7 : cr >= 17 ? 6 : cr >= 13 ? 5 : cr >= 9 ? 4 : cr >= 5 ? 3 : 2);
const mod = score => Math.floor((Number(score) - 10) / 2);
const signed = s => Number(String(s).replace(/\s+/g, ""));

/** Labels of the header, per language: each finds where its value starts. Order does not matter, positions do. */
const LABELS = {
  en: {
    ac: /\b(?:AC|Armor Class)(?=\s+\d)/g, initiative: /\bInitiative(?=\s+[+-]?\s?\d)/g, hp: /\b(?:HP|Hit Points)(?=\s+\d)/g,
    speed: /\bSpeed(?=\s+\d|\s+\w+\s+\d)/g, saves: /\bSaving Throws\b/g, skills: /\bSkills\b/g,
    vulnerabilities: /\b(?:Damage )?Vulnerabilities\b/g, resistances: /\b(?:Damage )?Resistances\b/g,
    immunities: /\b(?<!Condition )(?:Damage )?Immunities\b/g, conditionImmunities: /\bCondition Immunities\b/g, gear: /\bGear\b(?=\s)/g,
    senses: /\bSenses\b/g, languages: /\bLanguages\b/g, cr: /\b(?:CR|Challenge)(?=\s+\d)/g, pb: /\bProficiency Bonus(?=\s+\+?\d)/g
  },
  fr: {
    ac: /\b(?:CA|Classe d'armure)(?=\s+\d)/g, initiative: /\bInitiative(?=\s+[+-]?\s?\d)/g, hp: /\b(?:PV|Points de vie)(?=\s+\d)/g,
    speed: /\bVitesse(?=\s+\d|\s+\p{L}+\s+\d)/gu, saves: /\bJets de sauvegarde\b/g, skills: /\bCompétences\b/g,
    vulnerabilities: /\bVulnérabilités(?: aux dégâts)?/g, resistances: /\bRésistances(?: aux dégâts)?/g,
    immunities: /\bImmunités(?! (?:aux|contre les) (?:états|conditions))(?: aux dégâts)?/g,
    conditionImmunities: /\bImmunités (?:aux|contre les) (?:états|conditions)/g, gear: /\bÉquipement\b/g,
    senses: /(?<![\p{L}])Sens(?=\s)/gu, languages: /\bLangues\b/g, cr: /\b(?:FP|Dangerosité)(?=\s+\d)/g, pb: /\bBonus de maîtrise(?=\s+\+?\d)/g
  }
};

/** Section headings, longest first. */
const SECTIONS = [
  ["legendary", /^(?:Legendary Actions|LEGENDARY ACTIONS|Actions légendaires|ACTIONS LÉGENDAIRES)$/i, /\b(?:Legendary Actions|LEGENDARY ACTIONS|Actions légendaires)\b/],
  ["lair", /^(?:Lair Actions|LAIR ACTIONS|Actions de repaire)$/i, /\b(?:Lair Actions|LAIR ACTIONS|Actions de repaire)\b/],
  ["bonus", /^(?:Bonus Actions|BONUS ACTIONS|Actions bonus|ACTIONS BONUS)$/i, /\b(?:Bonus Actions|BONUS ACTIONS|Actions bonus|ACTIONS BONUS)\b/],
  ["reactions", /^(?:Reactions|REACTIONS|Réactions|RÉACTIONS)$/i, /\b(?:Reactions|REACTIONS|Réactions|RÉACTIONS)\b/],
  ["actions", /^(?:Actions|ACTIONS)$/, /\b(?:Actions|ACTIONS)\b/],
  ["traits", /^(?:Traits|TRAITS)$/, /\b(?:Traits|TRAITS)\b/]
];

/** Words a header value or a "Name." entry may hold that a heading or another label in it betrays (mixed columns). */
const STRAY_LABELS = /\b(?:Armor Class \d|Hit Points \d|Speed \d+ ft|Saving Throws [A-Z]|Skills [A-Z]|Senses [A-Za-z]|Languages [A-Z]|Challenge \d|Classe d'armure \d|Points de vie \d|Vitesse \d|Compétences [A-Z]|Langues [a-zA-Z]|Dangerosité \d|(?<![a-z] )\b(?:AC|CA) \d+ Initiative)\b/;

const SMALL_EN = "of|the|and|or|in|on|a|an|to|with|from|for|at";
const SMALL_FR = "de|du|des|la|le|les|l'|d'|à|et|en|par|sur|au|aux|pour|dans|ou";
const CAP_WORD = String.raw`(?:[A-ZÀ-Ý][\p{L}'’-]*|\d+)`;
const LOW_WORD = String.raw`[\p{Ll}][\p{L}'’-]*`;

/** A field: its value, how sure, and where it was read. */
const field = (value, m, text, extra={}, confidence="exact") => {
  const fragment = (typeof m === "string") ? m : m[0];
  const start = (typeof m === "string") ? text.indexOf(m) : m.index;
  return { value, confidence, fragment, start, end: start + fragment.length, ...extra };
};

/**
 * Cleans the pasted text and keeps its lines. A word cut at the end of a line is joined first ("crea-" / "ture").
 * @returns {{text: string, markup: string[], repairs: object}}
 */
function prepare(raw) {
  let s = String(raw ?? "").replace(/\r\n?/g, "\n");
  let hyphenations = 0;
  s = s.replace(/(\p{L})-[ \t]*\n[ \t]*(\p{Ll})/gu, (_, a, b) => { hyphenations++; return a + b; });
  // One paragraph per pasted line: normalizeText then keeps every line (it only joins the lines of one paragraph).
  const cleaned = normalizeText(s.replace(/\n/g, "\n\n"));
  return { text: cleaned.text, markup: cleaned.markup, repairs: { ...cleaned.repairs, hyphenations: cleaned.repairs.hyphenations + hyphenations } };
}

/** The language of a stat block: its labels first, then its small words. */
function languageOf(text, hint) {
  const fr = (/\b(?:CA|PV|FP) \d/.test(text) ? 2 : 0) + (/\b(?:Vitesse|Compétences|Langues|Classe d'armure|Points de vie|Dangerosité)\b/.test(text) ? 2 : 0);
  const en = (/\b(?:AC|HP|CR) \d/.test(text) ? 2 : 0) + (/\b(?:Speed|Skills|Languages|Armor Class|Hit Points|Challenge)\b/.test(text) ? 2 : 0);
  const words = detectLanguage(text, hint);
  if ( fr > en ) return { language: "fr", detected: "fr", hinted: words.hinted, sure: true };
  if ( en > fr ) return { language: "en", detected: "en", hinted: words.hinted, sure: true };
  return words;
}

/** Which layout: 2024 (AC / HP / MOD SAVE / CR (XP; PB) / "Attack Roll:") or 2014 (Armor Class / Hit Points / Challenge / "to hit"). */
function layoutOf(text) {
  const y24 = [/\b(?:AC|CA) \d+ Initiative\b/, /\bMOD\s+(?:SAVE|JS)\b/, /\b(?:CR|FP) [\d/]+ \((?:XP|PX)/, /\bAttack Roll\s*:|\bJet d'attaque\b/, /\b(?:HP|PV) \d/]
    .filter(re => re.test(text)).length;
  const y14 = [/\bArmor Class \d|\bClasse d'armure \d/, /\bHit Points \d|\bPoints de vie \d/, /\bChallenge \d|\bDangerosité \d/, /\bto hit\b|\bau toucher\b/, /\bSTR\s+DEX\s+CON\b|\bFOR\s+DEX\s+CON\b/]
    .filter(re => re.test(text)).length;
  if ( !y24 && !y14 ) return "unknown";
  return (y24 >= y14) ? "2024" : "2014";
}

/** Where the section headings are: a line of its own, or, in a text with no line breaks there, a heading word before an entry. */
function findSections(text, from) {
  const found = [];
  let offset = 0;
  for ( const line of text.split("\n") ) {
    const start = offset;
    offset += line.length + 1;
    if ( start < from ) continue;
    const t = line.trim();
    for ( const [kind, whole] of SECTIONS ) {
      if ( whole.test(t) ) { found.push({ kind, start, end: start + line.length, fragment: t }); break; }
    }
  }
  // Inline headings (a one-line copy): "… PB +2) Traits Pack Tactics. The …", "… damage. Actions Bite. …".
  for ( const [kind, , inline] of SECTIONS ) {
    const re = new RegExp(String.raw`(?:^|[.)\]]\s+|\n)(${inline.source.replace(/\\b/g, "")})(?=\s+(?:[A-ZÀ-Ý][^.\n]{0,80}\.\s|Legendary Action Uses|Utilisations d'action légendaire|[A-ZÀ-Ý][a-z]+ can take))`, "g");
    for ( const m of text.matchAll(re) ) {
      const start = m.index + m[0].indexOf(m[1]);
      if ( (start < from) || found.some(f => (f.start <= start) && (f.end > start)) ) continue;
      // "Legendary Actions" also holds "Actions": the longer heading was found first and covers it.
      found.push({ kind, start, end: start + m[1].length, fragment: m[1] });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** The positions of every header label of a language, sorted. */
function findLabels(text, language, end) {
  const out = [];
  for ( const [key, re] of Object.entries(LABELS[language] ?? LABELS.en) ) {
    for ( const m of text.matchAll(new RegExp(re.source, re.flags)) ) {
      if ( m.index >= end ) break;
      out.push({ key, start: m.index, end: m.index + m[0].length, label: m[0] });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The six abilities: a 2014 row, 2024 triplets (score, mod, save), or one value per line — all read the same once cleaned. */
function readAbilities(text, end) {
  const head = text.slice(0, end);
  const scores = {};
  let layout = null, first = Infinity, last = 0;
  // 2014 row: "STR DEX CON INT WIS CHA 14 (+2) 12 (+1) …".
  const rowRe = new RegExp(String.raw`\b(?:STR|FOR)\s+DEX\s+CON\s+INT\s+(?:WIS|SAG)\s+CHA\s+` + Array(6).fill(String.raw`(\d{1,2})\s*\(\s*(${SIGNED})\s*\)`).join(String.raw`\s+`));
  const row = rowRe.exec(head);
  if ( row ) {
    ABILITY_KEYS.forEach((k, i) => { scores[k] = { value: Number(row[1 + i * 2]), mod: signed(row[2 + i * 2]) }; });
    return { value: scores, layout: "row", fragment: row[0], start: row.index, end: row.index + row[0].length, confidence: "exact" };
  }
  for ( const k of ABILITY_KEYS ) {
    const names = ABBR[k].join("|");
    // 2024: "Str 14 +2 +2" (score, mod, save); 2014 per ability: "STR 14 (+2)".
    const y24 = new RegExp(String.raw`(?<![\p{L}])(?:${names})\s+(\d{1,2})\s+(${SIGNED})\s+(${SIGNED})(?![\d)])`, "u").exec(head);
    const y14 = y24 ? null : new RegExp(String.raw`(?<![\p{L}])(?:${names})\s+(\d{1,2})\s*\(\s*(${SIGNED})\s*\)`, "u").exec(head);
    const m = y24 ?? y14;
    if ( !m ) continue;
    scores[k] = { value: Number(m[1]), mod: signed(m[2]), ...(y24 ? { save: signed(m[3]) } : {}) };
    layout ??= y24 ? "triplets" : "perAbility";
    first = Math.min(first, m.index);
    last = Math.max(last, m.index + m[0].length);
  }
  if ( !Object.keys(scores).length ) return null;
  const fragment = text.slice(first, last);
  return { value: scores, layout, fragment, start: first, end: last, confidence: (Object.keys(scores).length === 6) ? "exact" : "guess",
    oneValuePerLine: /\n/.test(fragment) && fragment.split("\n").length >= 12 };
}

/** Size, type (subtype, swarm) and alignment, from the line under the name. */
function readIdentity(text, language, end) {
  const head = text.slice(0, end);
  const TYPE = alternation("creatureType");
  const SIZE_EN = "Tiny|Small|Medium|Large|Huge|Gargantuan";
  const out = {};
  // "Medium Humanoid (Goblinoid), Chaotic Neutral"; "Medium or Small Humanoid"; "Medium Swarm of Tiny Beasts, Unaligned".
  const en = new RegExp(String.raw`\b(${SIZE_EN})(?: or (${SIZE_EN}))? (?:(Swarm) of (${SIZE_EN}) )?(${TYPE})(?: \(([^)]*)\))?(?:,\s*([^\n]*?))?(?=\s*\n|\s+(?:AC|Armor Class)\s+\d|$)`, "i");
  // "Humanoïde de taille M (gobelinoïde), neutre mauvais"; "Humanoïde (gobelinoïde) de taille P, chaotique neutre";
  // "Petit humanoïde (gobelinoïde), neutre mauvais".
  const fr1 = new RegExp(String.raw`(?<![\p{L}])(${TYPE})(?: \(([^)]*)\))? de taille (TP|P|M|G|TG|Gig|très petite|petite|moyenne|grande|très grande|gigantesque)(?: \(([^)]*)\))?(?: ou (TP|P|M|G|TG))?(?:,\s*([^\n]*?))?(?=\s*\n|\s+(?:CA|Classe d'armure)\s+\d|$)`, "iu");
  const fr2 = new RegExp(String.raw`(?<![\p{L}])(Très petite?|Petite?|Moyenne?|Grande?|Très grande?|Gigantesque) (${TYPE})(?: \(([^)]*)\))?(?:,\s*([^\n]*?))?(?=\s*\n|\s+(?:CA|Classe d'armure)\s+\d|$)`, "iu");
  let m;
  if ( (language !== "fr") && (m = en.exec(head)) ) {
    out.size = field(keyOf("size", m[1], "en"), m, text, { alternative: m[2] ? keyOf("size", m[2], "en") : null });
    out.type = field(keyOf("creatureType", m[5]), m, text, { subtype: m[6]?.trim() ?? "", swarm: m[3] ? keyOf("size", m[4], "en") : "" });
    if ( m[7] ) out.alignment = field(m[7].trim(), m, text);
  }
  else if ( (m = fr1.exec(head)) ) {
    const size = FR_SIZE[m[3].toLowerCase()] ?? keyOf("size", m[3], "fr");
    out.size = field(size, m, text);
    out.type = field(keyOf("creatureType", m[1]), m, text, { subtype: (m[2] ?? m[4] ?? "").trim(), swarm: "" });
    if ( m[6] ) out.alignment = field(m[6].trim(), m, text);
  }
  else if ( (m = fr2.exec(head)) || ((language !== "en") && (m = en.exec(head))) ) {
    if ( m.length > 7 ) {
      out.size = field(keyOf("size", m[1]), m, text);
      out.type = field(keyOf("creatureType", m[5]), m, text, { subtype: m[6]?.trim() ?? "", swarm: "" });
      if ( m[7] ) out.alignment = field(m[7].trim(), m, text);
    }
    else {
      out.size = field(keyOf("size", m[1].toLowerCase().replace(/e$/, "e")) ?? keyOf("size", m[1]), m, text);
      out.type = field(keyOf("creatureType", m[2]), m, text, { subtype: m[3]?.trim() ?? "", swarm: "" });
      if ( m[4] ) out.alignment = field(m[4].trim(), m, text);
    }
  }
  return out;
}

/**
 * The value of a list label: its line, and the next ones while the list visibly goes on (a line ending with a comma, a line
 * starting in lowercase, or one the caller names) — a PDF copy breaks long lists.
 */
function listValue(raw, more=null) {
  const lines = String(raw).replace(/^[ \t]+/, "").split("\n");
  let out = lines[0];
  for ( const line of lines.slice(1) ) {
    if ( /[,;]\s*$/.test(out) || /^\s*\p{Ll}/u.test(line) || (more && more.test(line.trim())) ) out += `\n${line}`;
    else break;
  }
  return out.trim();
}

/** A list value cut at commas and semicolons (outside parentheses). */
const splitList = s => String(s ?? "").split(/[,;](?![^(]*\))/).map(x => x.trim()).filter(Boolean);

/** Damage types and conditions of a defence line; the rest kept as custom text. 2024 "Immunities" holds both, ";"-separated. */
function readDefence(value) {
  const types = [], conditions = [], custom = [];
  let bypass = false;
  for ( const part of String(value).split(/;/) ) {
    if ( /\bnonmagical|non magiques?|non-magique/i.test(part) ) bypass = true;
    const words = part.replace(/\b(?:and|et|from|de|d'|les|attacks?|attaques?|nonmagical|non magiques?|that aren't [^,;]*)\b/gi, ",").split(/,/).map(w => w.trim()).filter(Boolean);
    for ( const w of words ) {
      const t = keyOf("damageType", w) ?? keyOf("damageType", w.replace(/s$/, ""));
      const c = keyOf("condition", w) ?? (/^(?:exhaustion|épuisement)$/i.test(w) ? "exhaustion" : null);
      if ( t ) types.push(t);
      else if ( c ) conditions.push(c);
      else if ( !/^(?:damage|dégâts)$/i.test(w) ) custom.push(w);
    }
  }
  return { types: [...new Set(types)], conditions: [...new Set(conditions)], custom, bypasses: bypass ? ["mgc"] : [] };
}

/** Speeds: "30 ft., Fly 60 ft. (hover), Swim 30 ft." / "9 m, vol 18 m (vol stationnaire)". */
function readSpeed(value) {
  const speeds = {};
  let hover = false, converted = false, read = 0;
  for ( const part of splitList(value.replace(/\((?:hover|vol stationnaire)\)/gi, m => { hover = true; return ""; })) ) {
    const m = new RegExp(String.raw`^(?:(\p{L}+)\s+)?(${NUM})\s*(${UNIT})`, "u").exec(part);
    if ( !m ) continue;
    const kind = m[1] ? keyOf("movement", m[1]) : "walk";
    const feet = toFeet(m[2], m[3].replace(/\.$/, ""));
    if ( !kind || !feet ) continue;
    speeds[kind] = feet.feet;
    converted ||= feet.converted;
    read++;
  }
  if ( /\bhover|stationnaire\b/i.test(value) ) hover = true;
  return { speeds, hover, converted, read };
}

/** Senses: "Darkvision 60 ft.; Passive Perception 14" / "vision dans le noir 18 m ; Perception passive 14". */
function readSenses(value) {
  const ranges = {};
  let passive = null, converted = false;
  const special = [];
  for ( const part of splitList(value) ) {
    const p = /\b(?:Passive Perception|Perception passive)\s+(\d+)/i.exec(part);
    if ( p ) { passive = Number(p[1]); continue; }
    const m = new RegExp(String.raw`^(${alternation("sense")})\s+(${NUM})\s*(${UNIT})(?:\s*\(([^)]*)\))?`, "iu").exec(part);
    if ( !m ) { special.push(part); continue; }
    const feet = toFeet(m[2], m[3].replace(/\.$/, ""));
    ranges[keyOf("sense", m[1])] = feet.feet;
    converted ||= feet.converted;
    if ( m[4] ) special.push(m[4]);
  }
  return { ranges, passive, special: special.join("; "), converted };
}

/** Languages: dnd5e keys for the ones the lexicon knows, the rest as text; telepathy with its range. */
function readLanguages(value) {
  const known = [], custom = [];
  let telepathy = null;
  if ( /^\s*(?:—|-|none|aucune)\s*$/i.test(value) ) return { known, custom, telepathy };
  for ( const part of splitList(value) ) {
    const t = new RegExp(String.raw`\b(?:telepathy|télépathie)\s+(${NUM})\s*(${UNIT})`, "iu").exec(part);
    if ( t ) { telepathy = toFeet(t[1], t[2].replace(/\.$/, ""))?.feet ?? null; continue; }
    const key = keyOf("language", part.replace(/^(?:the|le|la|l')\s+/i, ""));
    if ( key ) known.push(key);
    else custom.push(part);
  }
  return { known, custom, telepathy };
}

/** "1/4" → 0.25. */
const crValue = s => (String(s).includes("/") ? Number(s.split("/")[0]) / Number(s.split("/")[1]) : Number(s));

/** The usage notes of an entry's name: recharge, uses per day, per rest, legendary cost, the rest kept as a note. */
export function readUsage(note) {
  const s = String(note ?? "");
  const usage = {};
  let m;
  if ( (m = /\bRecharge\s*(\d)(?:\s*-\s*(\d))?/i.exec(s)) ) usage.recharge = Number(m[1]);
  if ( (m = /\bRecharges? (?:after|à la fin d'|after finishing) an? (Short|Long)(?: or Long)? Rest\b|\brecharge après un repos (court|long)\b/i.exec(s)) ) {
    usage.rest = /short|court/i.test(m[1] ?? m[2]) ? "sr" : "lr";
  }
  if ( (m = /\b(\d+)\s*\/\s*(?:Day|jour)\b(\s*(?:each|chacun|chacune))?/i.exec(s)) ) { usage.perDay = Number(m[1]); if ( m[2] ) usage.each = true; }
  if ( (m = /\bCosts? (\d+) Actions\b|\bcoûte (\d+) actions\b/i.exec(s)) ) usage.cost = Number(m[1] ?? m[2]);
  const rest = s.replace(/\bRecharge\s*\d(?:\s*-\s*\d)?|\bRecharges? after an? \w+(?: or Long)? Rest|\brecharge après un repos \w+|\b\d+\s*\/\s*(?:Day|jour)(?:\s*(?:each|chacun|chacune))?|\bCosts? \d+ Actions|\bcoûte \d+ actions|,?\s*or\b[^,]*in Lair|,?\s*ou\b[^,]*dans (?:son|le) repaire/gi, "")
    .replace(/^[\s,;]+|[\s,;]+$/g, "");
  if ( rest ) usage.note = rest;
  return usage;
}

/** An attack of an entry: kind, to-hit, reach, range — 2024 "Melee Attack Roll: +4, reach 5 ft." and 2014 "+4 to hit". */
export function readEntryAttack(body) {
  const forms = [
    [/\b(Melee|Ranged|Melee or Ranged) Attack Roll\s*:\s*([+-]\s?\d+)/i, m => ({ range: m[1], bonus: signed(m[2]), spell: false })],
    [/\b(Melee|Ranged|Melee or Ranged) (Weapon|Spell) Attack\s*:\s*([+-]\s?\d+) to hit/i, m => ({ range: m[1], bonus: signed(m[3]), spell: /spell/i.test(m[2]) })],
    [/\bJet d'attaque (au corps à corps|à distance|au corps à corps ou à distance)\s*:\s*([+-]\s?\d+)/i, m => ({ range: m[1], bonus: signed(m[2]), spell: false })],
    [/\bAttaque (d'arme|de sort) (au corps à corps|à distance|au corps à corps ou à distance)\s*:\s*([+-]\s?\d+) au toucher/i, m => ({ range: m[2], bonus: signed(m[3]), spell: /sort/i.test(m[1]) })]
  ];
  for ( const [re, shape] of forms ) {
    const m = re.exec(body);
    if ( !m ) continue;
    const s = shape(m);
    const both = /or|ou/i.test(s.range);
    const kind = both ? "melee" : (/melee|corps/i.test(s.range) ? "melee" : "ranged");
    const reach = new RegExp(String.raw`\b(?:reach|allonge)\s+(${NUM})\s*(${UNIT})`, "iu").exec(body);
    const range = new RegExp(String.raw`\b(?:range|portée)\s+(${NUM})(?:\s*/\s*(${NUM}))?\s*(${UNIT})`, "iu").exec(body);
    const reachFeet = reach ? toFeet(reach[1], reach[2].replace(/\.$/, "")) : null;
    const normal = range ? toFeet(range[1], range[3].replace(/\.$/, "")) : null;
    const long = range?.[2] ? toFeet(range[2], range[3].replace(/\.$/, "")) : null;
    return { kind, thrown: both, bonus: s.bonus, spell: s.spell, reach: reachFeet?.feet ?? null, range: normal?.feet ?? null, long: long?.feet ?? null,
      converted: !!(reachFeet?.converted || normal?.converted), fragment: m[0], start: m.index, end: m.index + m[0].length };
  }
  return null;
}

/** The trigger of a 2024 reaction ("Trigger: … Response: …"), or the "in response to" of a 2014 one. */
function readTrigger(body) {
  const m = /\b(?:Trigger|Déclencheur)\s*:\s*([^.]*\.)/i.exec(body) ?? /\b(?:in response to|en réaction à) ([^.]*)/i.exec(body);
  return m ? m[1].trim() : "";
}

/**
 * Where the "Name. Text" entries of a section start.
 * @param {string} text    the whole cleaned text
 * @param {number} from    section body start
 * @param {number} to      section body end
 * @param {string} language
 */
function findEntries(text, from, to, language) {
  const body = text.slice(from, to);
  const small = (language === "fr") ? `${SMALL_EN}|${SMALL_FR}` : SMALL_EN;
  // English names: every word capitalised but small words. French names: the first word only (« Attaques multiples »), four words at most.
  const nameEn = String.raw`${CAP_WORD}(?:[ -](?:${CAP_WORD}|${small}))*`;
  const nameFr = String.raw`${CAP_WORD}(?:[ -](?:${LOW_WORD}|${CAP_WORD})){0,4}`;
  const name = (language === "fr") ? `(?:${nameFr}|${nameEn})` : nameEn;
  const re = new RegExp(String.raw`(^\s*|\n|[.!?)\]"]\s+)(${name})(\s*\([^()]{1,90}\))?\s*\.(?=\s+\S)`, "gu");
  const out = [];
  for ( const m of body.matchAll(re) ) {
    const lead = m[1];
    const nameText = m[2].trim();
    const words = nameText.split(/\s+/);
    if ( words.length > 8 ) continue;
    // Labels that close with a period and are not entry names.
    if ( /^(?:Hit|Touché|Failure|Échec|Success|Réussite|Trigger|Response|Déclencheur|Réponse|Each|Chaque|The|It|Le|La|Il|Elle|Si|If|A|An|Un|Une)$/i.test(nameText) ) continue;
    const at = from + m.index + lead.length;
    const sectionStart = !text.slice(from, at).trim();
    const atLineStart = sectionStart || lead.includes("\n") || (at === 0) || (text[at - 1] === "\n");
    // A line that starts with "Word." after a line that did not end its sentence: the rest of that sentence (a PDF line break),
    // unless the name is followed by an attack or a save, which only an entry starts with.
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 40).trimStart();
    const strong = /^(?:(?:Melee|Ranged)(?: or Ranged)?(?: Weapon| Spell)? Attack|[A-Z][a-z]+ Saving Throw\s*:|Jet d'attaque|Jet de sauvegarde|Attaque (?:d'arme|de sort))/.test(after);
    if ( !sectionStart && lead.includes("\n") && !/[.!?)\]"]$/.test(text.slice(0, at).trimEnd()) && !strong ) continue;
    // Inside a line, after a sentence: only when this paragraph holds several entries (a one-line copy), or the name is strong.
    const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, text.indexOf("\n", at) === -1 ? text.length : text.indexOf("\n", at));
    if ( !atLineStart && (line.length < 300) && !/^(?:Multiattack|Attaques multiples)$/i.test(nameText) ) continue;
    const name = nameText.replace(/\s+/g, " ");
    out.push({ start: at, nameEnd: at + m[2].length + (m[3]?.length ?? 0), name, note: m[3] ? m[3].trim().slice(1, -1).replace(/\s+/g, " ") : "",
      bodyStart: from + m.index + m[0].length + (body.slice(m.index + m[0].length).length - body.slice(m.index + m[0].length).trimStart().length), atLineStart });
  }
  return out;
}

/**
 * Reads a pasted stat block.
 * @param {string} raw                         the pasted text (plain, Markdown or HTML)
 * @param {{language?: string|null}} [options]  a hint ("en", "fr") used only when the text does not decide
 * @returns {object}  see the module's head; `header`: fields `{ value, confidence, fragment, start, end, … }`; `entries`: one per
 *   "Name. Text", with `section`, `name`, `usage`, `attack`, `save`, `damage`, `area`, `half`, `trigger`, `text` and positions.
 */
export function readStatBlock(raw, { language=null }={}) {
  const { text, markup, repairs } = prepare(raw);
  const lang = languageOf(text, language);
  const L = (lang.language === "fr") ? "fr" : "en";
  const layout = layoutOf(text);
  const warnings = [];
  const header = {};

  // Where the header ends: the first section heading, or (2014: traits under the header with no heading) the first entry after
  // the challenge line.
  const sections = findSections(text, 0);
  const firstHeading = sections[0]?.start ?? text.length;
  const labels = findLabels(text, L, firstHeading);
  const abilities = readAbilities(text, firstHeading);

  // Name: the first line, when it is not already a label line.
  const firstLine = text.split("\n")[0] ?? "";
  const identity = readIdentity(text, L, firstHeading);
  let nameText = firstLine;
  if ( identity.size && (identity.size.start < firstLine.length) ) nameText = text.slice(0, identity.size.start);
  nameText = nameText.trim().replace(/[.,:;]$/, "");
  if ( nameText && !/^(?:AC|CA|Armor Class|HP|PV)\b/.test(nameText) ) header.name = { value: nameText, confidence: "exact", fragment: nameText, start: text.indexOf(nameText), end: text.indexOf(nameText) + nameText.length };
  Object.assign(header, identity);

  // Each label's value runs to the next label (or the abilities, or the first heading).
  const stops = [...labels.map(l => l.start), ...(abilities ? [abilities.start] : []), firstHeading].sort((a, b) => a - b);
  const valueOf = l => {
    const end = stops.find(s => s > l.start) ?? firstHeading;
    const raw = text.slice(l.end, end);
    return { raw, start: l.end, end };
  };
  let headerEnd = Math.max(header.name?.end ?? 0, identity.type?.end ?? 0, abilities?.end ?? 0);
  const consumed = (start, len) => { headerEnd = Math.max(headerEnd, start + len); };
  const span = (l, m, extra) => {
    const fragment = text.slice(l.start, l.end + m.index + m[0].length).trimEnd();
    return { fragment, start: l.start, end: l.start + fragment.length, ...extra };
  };
  const pending = new Set();
  for ( const l of labels ) {
    if ( header[l.key] && (l.key !== "immunities") ) continue;
    const v = valueOf(l);
    let m;
    switch ( l.key ) {
      case "ac":
        if ( (m = /^\s+(\d+)(?:\s*\(([^)]*)\))?/.exec(v.raw)) ) header.ac = { value: Number(m[1]), note: m[2]?.trim() ?? "", confidence: "exact", ...span(l, m) };
        break;
      case "initiative":
        if ( (m = new RegExp(String.raw`^\s+(${SIGNED})(?:\s*\((\d+)\))?`).exec(v.raw)) ) header.initiative = { value: signed(m[1]), score: m[2] ? Number(m[2]) : null, confidence: "exact", ...span(l, m) };
        break;
      case "hp":
        if ( (m = /^\s+(\d+)(?:\s*\(\s*(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*\))?/.exec(v.raw)) ) header.hp = { value: Number(m[1]), formula: m[2] ? m[2].replace(/\s+/g, " ").replace(/(\d)([+-])/g, "$1 $2").replace(/([+-])(\d)/g, "$1 $2") : "", confidence: m[2] ? "exact" : "guess", ...span(l, m) };
        break;
      case "speed": {
        m = new RegExp(String.raw`^\s+((?:(?:\p{L}+\s+)?${NUM}\s*${UNIT}(?:\s*\([^)]*\))?\s*[,;]?\s*)+)`, "u").exec(v.raw);
        if ( !m ) break;
        const s = readSpeed(m[1]);
        if ( s.read ) header.speed = { value: s.speeds, hover: s.hover, converted: s.converted, confidence: "exact", ...span(l, m) };
        break;
      }
      case "saves": {
        m = new RegExp(String.raw`^\s+((?:${ABBR_ALT}\s*${SIGNED}\s*,?\s*)+)`).exec(v.raw);
        if ( !m ) break;
        const saves = {};
        for ( const x of m[1].matchAll(new RegExp(String.raw`(${ABBR_ALT})\s*(${SIGNED})`, "g")) ) { const k = abbrKey(x[1]); if ( k ) saves[k] = signed(x[2]); }
        header.saves = { value: saves, confidence: "exact", ...span(l, m) };
        break;
      }
      case "skills": {
        const SKILL = alternation("skill");
        m = new RegExp(String.raw`^\s+((?:${SKILL}\s*${SIGNED}\s*,?\s*)+)`, "iu").exec(v.raw);
        if ( !m ) break;
        const skills = {};
        for ( const x of m[1].matchAll(new RegExp(String.raw`(${SKILL})\s*(${SIGNED})`, "giu")) ) { const k = keyOf("skill", x[1]); if ( k ) skills[k] = signed(x[2]); }
        header.skills = { value: skills, confidence: "exact", ...span(l, m) };
        break;
      }
      case "resistances": case "vulnerabilities": case "immunities": case "conditionImmunities": {
        const value = listValue(v.raw);
        if ( !value ) break;
        const d = readDefence(value);
        const at = { fragment: text.slice(l.start, l.end + v.raw.indexOf(value) + value.length), start: l.start, end: l.end + v.raw.indexOf(value) + value.length };
        const extra = { confidence: d.custom.length ? "guess" : "exact", ...at };
        if ( l.key === "conditionImmunities" ) header.conditionImmunities = { value: d.conditions, custom: d.custom.join(", "), ...extra };
        else {
          header[l.key] = { value: d.types, custom: d.custom.join(", "), bypasses: d.bypasses, ...extra };
          // 2024: "Immunities Poison; Poisoned" — the conditions of the same line.
          if ( (l.key === "immunities") && d.conditions.length ) header.conditionImmunities ??= { value: d.conditions, custom: "", ...extra };
        }
        if ( d.custom.length ) pending.add(l.key);
        break;
      }
      case "gear": {
        const value = listValue(v.raw);
        if ( value ) header.gear = { value: splitList(value), confidence: "exact", fragment: `${l.label} ${value}`, start: l.start, end: l.end + v.raw.indexOf(value) + value.length };
        break;
      }
      case "senses": {
        const value = listValue(v.raw, /^(?:Passive Perception|Perception passive)/i);
        const s = readSenses(value);
        header.senses = { value: s.ranges, passive: s.passive, special: s.special, converted: s.converted, confidence: s.special ? "guess" : "exact",
          fragment: `${l.label} ${value}`, start: l.start, end: l.end + v.raw.indexOf(value) + value.length };
        break;
      }
      case "languages": {
        const value = listValue(v.raw);
        const s = readLanguages(value);
        header.languages = { value: s.known, custom: s.custom.join("; "), telepathy: s.telepathy, confidence: s.custom.length ? "guess" : "exact",
          fragment: `${l.label} ${value}`, start: l.start, end: l.end + v.raw.indexOf(value) + value.length };
        break;
      }
      case "cr": {
        m = /^\s+(\d+(?:\/\d)?)(?:\s*\(([^)]*)\))?/.exec(v.raw);
        if ( !m ) break;
        const inner = m[2] ?? "";
        const xp = /(?:XP|PX)\s*([\d][\d\s.,]*)|([\d][\d\s.,]*)\s*(?:XP|PX)/.exec(inner);
        const pb = /(?:PB|BM)\s*\+\s*(\d+)/.exec(inner);
        const cr = crValue(m[1]);
        header.cr = { value: cr, confidence: "exact", ...span(l, m) };
        if ( xp ) header.xp = { value: Number((xp[1] ?? xp[2]).replace(/[\s.,]/g, "")), confidence: "exact", ...span(l, m) };
        if ( pb ) header.pb = { value: Number(pb[1]), confidence: "exact", ...span(l, m) };
        break;
      }
      case "pb":
        if ( (m = /^\s+\+?\s*(\d+)/.exec(v.raw)) ) header.pb = { value: Number(m[1]), confidence: "exact", ...span(l, m) };
        break;
    }
    for ( const k of ["ac", "initiative", "hp", "speed", "saves", "skills", "resistances", "vulnerabilities", "immunities", "conditionImmunities", "gear", "senses", "languages", "cr", "xp", "pb"] ) {
      if ( header[k] ) consumed(header[k].start, header[k].end - header[k].start);
    }
  }
  if ( abilities ) header.abilities = abilities;
  if ( header.cr && !header.pb ) header.pb = { value: CR_PB(header.cr.value), confidence: "guess", fragment: header.cr.fragment, start: header.cr.start, end: header.cr.end, derived: true };
  if ( !header.ac && !header.hp && !abilities ) warnings.push({ code: "noHeader" });
  for ( const key of pending ) warnings.push({ code: "unknownWords", field: key, fragment: header[key]?.custom ?? "" });

  // The body: an implicit "traits" section between the header and the first heading, then each heading's section.
  const bodyStart = Math.min(Math.max(headerEnd, 0), firstHeading);
  const parts = [];
  if ( firstHeading > bodyStart && text.slice(bodyStart, firstHeading).trim() ) parts.push({ kind: "traits", heading: null, from: bodyStart, to: firstHeading });
  sections.forEach((s, i) => parts.push({ kind: s.kind, heading: s, from: s.end, to: sections[i + 1]?.start ?? text.length }));

  const pb = header.pb?.value ?? 2;
  const scores = abilities?.value ?? {};
  const modOf = k => (scores[k] ? mod(scores[k].value) : null);
  const entries = [];
  for ( const part of parts ) {
    const starts = findEntries(text, part.from, part.to, L);
    // The intro of a legendary section ("Legendary Action Uses: 3 …", "can take 3 legendary actions").
    const intro = text.slice(part.from, starts[0]?.start ?? part.to).trim();
    part.intro = intro;
    if ( part.kind === "legendary" ) {
      const uses = /\b(?:Legendary Action Uses|Utilisations d'actions? légendaires?)\s*:\s*(\d+)/i.exec(intro) ?? /\bcan take (\d+) legendary actions\b|\bpeut effectuer (\d+) actions légendaires\b/i.exec(intro);
      if ( uses ) {
        const at = text.indexOf(uses[0], part.from);
        header.legendaryActions = { value: Number(uses[1] ?? uses[2]), confidence: "exact", fragment: uses[0], start: at, end: at + uses[0].length };
      }
    }
    starts.forEach((s, i) => {
      const end = starts[i + 1]?.start ?? part.to;
      // One line per entry for the readers: a PDF line break inside a sentence is a space (same length: positions hold).
      const bodyText = text.slice(s.bodyStart, end).trim().replace(/\n/g, " ");
      const entry = { section: part.kind, name: s.name, note: s.note, usage: readUsage(s.note), start: s.start, nameEnd: s.nameEnd,
        bodyStart: s.bodyStart, end: s.bodyStart + text.slice(s.bodyStart, end).trimEnd().length, text: bodyText, warnings: [] };
      // Statements, positioned in the whole text.
      const shift = x => x && ({ ...x, start: x.start + s.bodyStart, end: x.end + s.bodyStart });
      entry.attack = shift(readEntryAttack(bodyText));
      entry.save = shift(readSaves(bodyText)[0] ?? null);
      entry.damage = readDamage(bodyText).map(shift);
      entry.area = shift(readAreas(bodyText)[0] ?? null);
      entry.half = !!readHalf(bodyText);
      if ( part.kind === "reactions" ) entry.trigger = readTrigger(bodyText);
      if ( part.kind === "legendary" && !entry.usage.cost ) entry.usage.cost = 1;
      // 2024 Legendary Resistance in the name: "(3/Day, or 4/Day in Lair)".
      if ( /^(?:Legendary Resistance|Résistance légendaire)/i.test(s.name) ) {
        header.legendaryResistances ??= { value: entry.usage.perDay ?? 1, confidence: entry.usage.perDay ? "exact" : "guess", fragment: text.slice(s.start, s.nameEnd), start: s.start, end: s.nameEnd };
      }
      // A cut entry: no closing punctuation — most often the other column of a PDF page took over.
      if ( bodyText && !/[.!?)"\]]$/.test(bodyText) ) entry.warnings.push({ code: "cutEntry" });
      const stray = STRAY_LABELS.exec(bodyText);
      if ( stray ) entry.warnings.push({ code: "labelInEntry", fragment: stray[0] });
      if ( entry.area?.converted || entry.attack?.converted ) entry.converted = true;
      entries.push(entry);
    });
    if ( !starts.length && intro && (part.kind !== "legendary") ) warnings.push({ code: "cutEntry", fragment: intro.slice(0, 60) });
  }

  // Consistency checks: reported, never fixed.
  for ( const [k, a] of Object.entries(scores) ) {
    if ( Number.isFinite(a.mod) && (a.mod !== mod(a.value)) ) warnings.push({ code: "abilityMod", ability: k, read: a.mod, expected: mod(a.value) });
    if ( Number.isFinite(a.save) && (a.save !== a.mod) && (a.save - a.mod !== pb) ) warnings.push({ code: "saveBonus", ability: k, read: a.save, expected: a.mod + pb });
  }
  for ( const [k, bonus] of Object.entries(header.saves?.value ?? {}) ) {
    if ( modOf(k) !== null && (bonus - modOf(k) !== pb) ) warnings.push({ code: "saveBonus", ability: k, read: bonus, expected: modOf(k) + pb });
  }
  const SKILL_ABILITY = { acr: "dex", ani: "wis", arc: "int", ath: "str", dec: "cha", his: "int", ins: "wis", itm: "cha", inv: "int", med: "wis",
    nat: "int", prc: "wis", prf: "cha", per: "cha", rel: "int", slt: "dex", ste: "dex", sur: "wis" };
  for ( const [k, bonus] of Object.entries(header.skills?.value ?? {}) ) {
    const m = modOf(SKILL_ABILITY[k]);
    if ( (m !== null) && ![pb, 2 * pb].includes(bonus - m) ) warnings.push({ code: "skillBonus", skill: k, read: bonus, expected: m + pb });
  }
  if ( header.hp?.formula ) {
    const d = /^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/.exec(header.hp.formula.replace(/\s+/g, ""));
    if ( d ) {
      const avg = Math.floor(Number(d[1]) * (Number(d[2]) + 1) / 2) + (d[4] ? (d[3] === "-" ? -1 : 1) * Number(d[4]) : 0);
      if ( avg !== header.hp.value ) warnings.push({ code: "hpAverage", read: header.hp.value, expected: avg, formula: header.hp.formula });
    }
  }
  if ( Number.isFinite(header.senses?.passive) && (modOf("wis") !== null) ) {
    const expected = 10 + (header.skills?.value?.prc ?? modOf("wis"));
    if ( expected !== header.senses.passive ) warnings.push({ code: "passivePerception", read: header.senses.passive, expected });
  }
  const seen = new Map();
  for ( const e of entries ) {
    const key = `${e.section}|${e.name.toLowerCase()}`;
    if ( seen.has(key) ) warnings.push({ code: "duplicateEntry", name: e.name });
    seen.set(key, true);
    if ( e.attack && !e.attack.spell && (modOf("str") !== null) ) {
      const options = [modOf("str"), modOf("dex")].filter(x => x !== null).map(m => m + pb);
      if ( !options.includes(e.attack.bonus) ) e.warnings.push({ code: "toHit", read: e.attack.bonus, expected: Math.max(...options) });
      // The damage bonus of the first part: the same ability's modifier.
      const first = e.damage[0];
      const b = first && /([+-])\s*(\d+)$/.exec(first.formula.replace(/\s+/g, ""));
      const used = (e.attack.bonus - pb === modOf("dex")) && (modOf("dex") > modOf("str")) ? modOf("dex") : ((e.attack.bonus - pb === modOf("str")) ? modOf("str") : Math.max(modOf("str"), modOf("dex") ?? -99));
      const bonus = b ? (b[1] === "-" ? -1 : 1) * Number(b[2]) : 0;
      if ( first && /d/.test(first.formula) && (bonus !== used) ) e.warnings.push({ code: "damageBonus", read: bonus, expected: used });
    }
    for ( const w of e.warnings ) warnings.push({ ...w, entry: e.name });
  }
  const converted = header.speed?.converted || header.senses?.converted || entries.some(e => e.converted);
  if ( converted ) warnings.push({ code: "metresConverted" });
  if ( repairs.hyphenations || repairs.ligatures ) warnings.push({ code: "repaired", count: repairs.hyphenations + repairs.ligatures });

  return {
    version: STATBLOCK_VERSION, text, markup, repairs, language: lang, layout,
    oneValuePerLine: !!abilities?.oneValuePerLine, warnings, header,
    sections: parts.map(p => ({ kind: p.kind, start: p.heading?.start ?? p.from, end: p.to, heading: p.heading?.fragment ?? null, intro: p.intro ?? "" })),
    entries
  };
}

/** Is this text a stat block? The test the item reader uses (core/text/header.mjs `detectNature`), plus the abilities. */
export function looksLikeStatBlock(raw) {
  const s = String(raw ?? "").slice(0, 1500);
  const ac = /\b(?:Armor Class|AC|CA|Classe d'armure) \d+/.test(s);
  const hp = /\b(?:Hit Points|HP|PV|Points de vie) \d+/.test(s);
  const abilities = new RegExp(String.raw`\b(?:STR|Str|FOR|For)\b[\s\S]{0,40}\b(?:DEX|Dex)\b`).test(s);
  return (ac && hp) || (abilities && (ac || hp));
}

export const _internals = { prepare, findSections, findEntries, readAbilities, readIdentity, readSpeed, readSenses, readLanguages, readDefence, LEXICON };
