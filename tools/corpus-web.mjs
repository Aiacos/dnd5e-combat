/**
 * The text reader against spells as web pages print them: spells under an open licence (CC-BY-4.0) taken from the Open5e API,
 * laid out the way pages print them, read by `readText`, and compared with the fields the API gives for each spell — the right
 * answer, field by field (level, school, ritual, casting time, range, duration, concentration, components, save, attack, damage,
 * area).
 *
 *   node tools/corpus-web.mjs [<output.md>] [--refresh] [--sample <fixture.json> <n>]
 *
 * Documents read (all CC-BY-4.0, see `DOCUMENTS`): the System Reference Documents 5.1 and 5.2 (Wizards of the Coast), the
 * Adventurer's Guide (EN Publishing, Level Up), Spells That Don't Suck (Somanyrobots) — the last two are third-party spells,
 * the case the reader is for. The raw data is cached in the system's temporary folder (`--refresh` downloads it again).
 * `--sample` writes `n` spells per document, in every shape, as a test fixture (with the attribution the tests' README gives).
 *
 * The shapes (`SHAPES`): `open5e`, the page of open5e.com as its own site renders it (checked against real pages on 2026-12-02:
 * labels alone on their line, "Spell" and the document key glued after the school, "Using a High-Level Spell Slot:",
 * "Cantrip Upgrade:", a source line); `compact`, the shape other web tools print ("Name / level 0 - evocation / Casting Time:
 * 1 action / …", "At Higher Levels."); `flat`, the compact shape with every line break lost (a copy that joined the lines);
 * `pdf`, lines cut every 50 characters with hyphenated words, as a copy from a PDF leaves them.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readText } from "../module/scripts/core/text/spell-text.mjs";

export const DOCUMENTS = Object.freeze({
  "srd-2024": "System Reference Document 5.2 by Wizards of the Coast (CC-BY-4.0)",
  "srd-2014": "System Reference Document 5.1 by Wizards of the Coast (CC-BY-4.0)",
  "a5e-ag": "Adventurer's Guide by EN Publishing (CC-BY-4.0)",
  "spells-that-dont-suck": "Spells That Don't Suck by Somanyrobots (CC-BY-4.0)"
});

const SCHOOLS = { abjuration: "abj", conjuration: "con", divination: "div", enchantment: "enc", evocation: "evo", illusion: "ill",
  necromancy: "nec", transmutation: "trs" };
const ABILITIES = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
const SHAPES_OF_AREA = { sphere: "sphere", cone: "cone", cube: "cube", cylinder: "cylinder", line: "line", emanation: "radius", radius: "radius" };

const title = s => String(s ?? "").replace(/_/g, " ").replace(/\b\p{L}/gu, c => c.toUpperCase());
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/** The API's casting time as pages print it: "action" → "Action", "bonus_action" → "Bonus Action", "1minute" → "1 Minute". */
function castingLabel(raw) {
  const s = String(raw ?? "").replace(/[-_]/g, " ").replace(/^(\d+)(?=[a-z])/i, "$1 ");
  return title(s);
}

function components(s, { specified=true }={}) {
  const list = [s.verbal && "V", s.somatic && "S", s.material && "M"].filter(Boolean).join(", ");
  return (s.material && specified && s.material_specified) ? `${list} (${s.material_specified})` : list;
}

/** The six shapes a GM may paste. Each takes an API spell and returns the text. */
export const SHAPES = Object.freeze({
  open5e(s) {
    const school = title(s.school?.name ?? s.school?.key ?? "");
    const classes = (s.classes ?? []).map(c => c.name).join(", ");
    const head = (s.level === 0) ? `${school} Cantrip${classes ? ` (${classes})` : ""}`
      : `Level ${s.level} ${school} Spell${s.ritual ? " (ritual)" : ""}${classes ? ` (${classes})` : ""}`;
    const duration = s.concentration ? `Concentration, Up To ${title(s.duration)}` : title(s.duration);
    const higher = s.higher_level ? `${(s.level === 0) ? "Cantrip Upgrade" : "Using a High-Level Spell Slot"}: \n\n${s.higher_level}\n\n` : "";
    return `${s.name}\n\n${head}${String(s.document?.key ?? "").toUpperCase()}\n\nCasting Time:\n${castingLabel(s.casting_time)}\n\nRange:\n${s.range_text ?? ""}\n\n`
      + `Duration:\n${duration}\n\nComponents:\n${components(s)}\n\n${s.desc ?? ""}\n\n${higher}Source: ${s.document?.name ?? ""} by ${s.document?.publisher?.name ?? ""} `;
  },
  compact(s) {
    const school = String(s.school?.name ?? "").toLowerCase();
    const duration = s.concentration ? `Concentration, up to ${s.duration}` : cap(s.duration);
    const time = castingLabel(s.casting_time).toLowerCase().replace(/^(action|bonus action|reaction)$/, "1 $1");
    return `${s.name}\nlevel ${s.level} - ${school}${s.ritual ? " (ritual)" : ""}\nCasting Time: ${time}\nRange: ${s.range_text ?? ""}\n`
      + `Components: ${components(s)}\nDuration: ${duration}\n${s.desc ?? ""}${s.higher_level ? `\nAt Higher Levels. ${s.higher_level}` : ""}`;
  },
  // The compact shape as a whole-block copy of such a site leaves it (checked on 2026-12-02): after the text, the classes glued
  // without spaces, the book, the name in the other language, the breadcrumb.
  compactTail(s) {
    const classes = (s.classes ?? []).map(c => c.name).join("");
    return `${SHAPES.compact(s)}\n\n${classes}\n${s.document?.name ?? ""}\n${s.name}\nDnD 5e Spells › ${s.name}`;
  },
  // A page that lays the header out in columns, labels in capitals alone on their line (checked on 2026-12-02), the material in a
  // footnote, tags and classes after the text.
  columns(s) {
    const ord = n => `${n}${(n === 1) ? "st" : (n === 2) ? "nd" : (n === 3) ? "rd" : "th"}`;
    const range = String(s.range_text ?? "").replace(/\b(\d+) feet\b/g, "$1 ft.").replace(/\bfoot\b/g, "ft.");
    const duration = s.concentration ? `Concentration ${title(s.duration)}` : title(s.duration);
    const save = s.saving_throw_ability ? `${String(s.saving_throw_ability).slice(0, 3).toUpperCase()} Save` : (s.attack_roll ? "Ranged" : "None");
    const effect = (s.damage_types ?? []).length ? title(s.damage_types[0]) : "Utility";
    const higher = s.higher_level ? `\n\n${(s.level === 0) ? "Cantrip Upgrade" : "Using a Higher-Level Spell Slot"}. ${s.higher_level}` : "";
    return `${s.name}\nLEVEL\n${(s.level === 0) ? "Cantrip" : ord(s.level)}\nCASTING TIME\n${castingLabel(s.casting_time).replace(/^(Action|Bonus Action|Reaction)$/, "1 $1")}${s.ritual ? " Ritual" : ""}\n`
      + `RANGE/AREA\n${range}\nCOMPONENTS\n${components(s, { specified: false })}${(s.material && s.material_specified) ? " *" : ""}\nDURATION\n${duration}\n`
      + `SCHOOL\n${title(s.school?.name ?? "")}\nATTACK/SAVE\n${save}\nDAMAGE/EFFECT\n${effect}\n\n${s.desc ?? ""}${higher}`
      + `${(s.material && s.material_specified) ? `\n\n* - (${s.material_specified})` : ""}\n\nSpell Tags: ${effect.toUpperCase()}\n\nAvailable For:\n\n${(s.classes ?? []).map(c => c.name.toUpperCase()).join(" ")}`;
  },
  // A page that prints the book code and the page under the name, then "Level 1 Enchantment" (checked on 2026-12-02).
  bookline(s) {
    const school = title(s.school?.name ?? "");
    const head = (s.level === 0) ? `${school} Cantrip` : `Level ${s.level} ${school}${s.ritual ? " (Ritual)" : ""}`;
    const duration = s.concentration ? `Concentration, up to ${s.duration}` : title(s.duration);
    const higher = s.higher_level ? `\n\n${(s.level === 0) ? "Cantrip Upgrade" : "Using a Higher-Level Spell Slot"}. ${s.higher_level}` : "";
    return `${s.name}\nSRD'24\np123\n\n${head}\nCasting Time: ${castingLabel(s.casting_time)}\nRange: ${s.range_text ?? ""}\nComponents: ${components(s)}\n`
      + `Duration: ${duration}\n\n\n${s.desc ?? ""}${higher}\nClasses: ${(s.classes ?? []).map(c => c.name).join(", ")}\n\nSource: SRD'24, page 123.`;
  },
  flat(s) {
    return SHAPES.compact(s).replace(/\s*\n+\s*/g, " ");
  },
  pdf(s) {
    return SHAPES.compact(s).split("\n").map(paragraph => {
      const lines = [];
      let line = "";
      for ( const word of paragraph.split(" ") ) {
        if ( (line.length + word.length + 1) <= 50 ) { line = line ? `${line} ${word}` : word; continue; }
        const room = 50 - line.length - 2;
        if ( (word.length >= 9) && (room >= 4) && /^[a-z]+[.,]?$/.test(word) ) { lines.push(`${line} ${word.slice(0, room)}-`); line = word.slice(room); }
        else { lines.push(line); line = word; }
      }
      lines.push(line);
      return lines.join("\n");
    }).join("\n");
  }
});

/** The right answer for a spell, from the API's own fields, in the reader's words. */
export function truthOf(s) {
  const range = String(s.range_text ?? "").trim();
  const feet = /^(\d+) (?:feet|foot)\b/i.exec(range)?.[1];
  const miles = /^(\d+) miles?\b/i.exec(range)?.[1];
  const units = /^self\b/i.test(range) ? "self" : /^touch\b/i.test(range) ? "touch" : feet ? "ft" : miles ? "mi" : null;
  const dur = String(s.duration ?? "").toLowerCase();
  const durUnits = /^instant/.test(dur) ? "inst" : /until dispelled/.test(dur) ? "disp" : /^special/.test(dur) ? "spec" : /^permanent/.test(dur) ? "perm"
    : /round/.test(dur) ? "round" : /minute/.test(dur) ? "minute" : /hour/.test(dur) ? "hour" : /day/.test(dur) ? "day" : null;
  const durValue = /^(\d+)/.exec(dur)?.[1];
  const ct = String(s.casting_time ?? "").toLowerCase();
  const activation = /bonus/.test(ct) ? "bonus" : /reaction/.test(ct) ? "reaction" : /minute/.test(ct) ? "minute" : /hour/.test(ct) ? "hour" : /action/.test(ct) ? "action" : null;
  const types = (s.damage_types ?? []).map(t => String(t).toLowerCase());
  return {
    level: s.level, school: SCHOOLS[String(s.school?.key ?? s.school?.name ?? "").toLowerCase()] ?? null, ritual: !!s.ritual,
    concentration: !!s.concentration, activation,
    range: units ? { units, value: feet ? Number(feet) : (miles ? Number(miles) : null) } : null,
    duration: durUnits ? { units: durUnits, value: durValue ? Number(durValue) : null } : null,
    components: { vocal: !!s.verbal, somatic: !!s.somatic, material: !!s.material },
    save: ABILITIES[String(s.saving_throw_ability ?? "").toLowerCase()] ?? null,
    attack: !!s.attack_roll,
    damage: (s.damage_roll && types.length) ? { formula: String(s.damage_roll).replace(/\s+/g, ""), type: types[0] } : null,
    area: (s.shape_type && SHAPES_OF_AREA[String(s.shape_type).toLowerCase()]) ? { shape: SHAPES_OF_AREA[String(s.shape_type).toLowerCase()], size: s.shape_size } : null
  };
}

/** What the reader read, in the same words as `truthOf`. */
export function readingOf(text) {
  const r = readText({ text });
  const h = r.header;
  const damage = r.statements.damage[0];
  const area = r.statements.areas[0];
  return {
    reading: r,
    got: {
      nature: r.nature, name: r.name?.value ?? null,
      level: h.level?.value ?? null, school: h.school?.value ?? null, ritual: !!h.ritual?.value, concentration: !!h.concentration?.value,
      activation: h.activation?.type ?? null,
      range: h.range ? { units: h.range.units, value: h.range.value ?? null } : null,
      duration: h.duration?.units ? { units: h.duration.units, value: h.duration.value ?? null } : null,
      components: h.components ? { vocal: !!h.components.vocal, somatic: !!h.components.somatic, material: !!h.components.material } : null,
      save: r.statements.saves[0]?.ability ?? null,
      attack: r.statements.attacks.length > 0,
      damage: damage ? { formula: damage.formula.replace(/\s+/g, ""), type: damage.type } : null,
      area: area ? { shape: area.shape, size: area.size } : null
    }
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The fields compared, and when a field counts: a header field always; a body field only when the API states it (a spell with
 * no save in the API does not test the save reader, a spell with no area does not test the area reader).
 */
export function compare(spell, text) {
  const truth = truthOf(spell);
  const { got, reading } = readingOf(text);
  const fields = {
    name: [spell.name, got.name], nature: ["spell", got.nature], level: [truth.level, got.level], school: [truth.school, got.school],
    ritual: [truth.ritual, got.ritual], concentration: [truth.concentration, got.concentration], activation: [truth.activation, got.activation],
    range: [truth.range, got.range], duration: [truth.duration, got.duration], components: [truth.components, got.components]
  };
  if ( truth.save ) fields.save = [truth.save, got.save];
  if ( truth.attack ) fields.attack = [true, got.attack];
  if ( truth.damage ) fields.damage = [truth.damage, got.damage];
  // The API gives a Line's width as its size: only the shape of a Line is compared.
  if ( truth.area ) fields.area = (truth.area.shape === "line") ? ["line", got.area?.shape ?? null] : [truth.area, got.area];
  // Fields the API cannot express (a range "Self (15-foot cone)", a duration "Special") are not counted.
  for ( const [key, [want]] of Object.entries(fields) ) if ( want === null ) delete fields[key];
  const misses = Object.entries(fields).filter(([, [want, have]]) => !same(want, have)).map(([key, [want, have]]) => ({ key, want, have }));
  return { fields: Object.keys(fields), misses, reading };
}

async function download(cache) {
  const all = [];
  for ( const doc of Object.keys(DOCUMENTS) ) {
    let url = `https://api.open5e.com/v2/spells/?document__key=${doc}&limit=100&format=json`;
    while ( url ) {
      const page = await fetch(url).then(r => { if ( !r.ok ) throw new Error(`${url}: ${r.status}`); return r.json(); });
      all.push(...page.results);
      url = page.next;
    }
  }
  writeFileSync(cache, JSON.stringify(all));
  return all;
}

if ( import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("corpus-web.mjs") ) {
  const args = process.argv.slice(2);
  const sampleAt = args.indexOf("--sample");
  const sample = (sampleAt >= 0) ? { file: args[sampleAt + 1], n: Number(args[sampleAt + 2] ?? 10) } : null;
  const out = args.find((a, i) => !a.startsWith("--") && (sampleAt < 0 || (i !== sampleAt + 1 && i !== sampleAt + 2))) ?? null;
  const dir = join(tmpdir(), "das-corpus-web");
  mkdirSync(dir, { recursive: true });
  const cache = join(dir, "open5e-spells.json");
  const spells = (args.includes("--refresh") || !existsSync(cache)) ? await download(cache) : JSON.parse(readFileSync(cache, "utf8"));

  if ( sample ) {
    // A fixed, varied choice per document: spells with a save, an attack, an area, a cantrip, a ritual, concentration — then the rest.
    const picked = [];
    for ( const doc of Object.keys(DOCUMENTS) ) {
      const of = spells.filter(s => s.document?.key === doc).sort((a, b) => a.key.localeCompare(b.key));
      const want = [s => s.level === 0, s => s.ritual, s => s.saving_throw_ability, s => s.attack_roll, s => s.shape_type, s => s.concentration, s => s.casting_time === "reaction",
        s => s.casting_time === "bonus_action", s => s.higher_level];
      const chosen = new Set();
      for ( const test of want ) { const s = of.find(x => test(x) && !chosen.has(x)); if ( s ) chosen.add(s); }
      for ( const s of of ) { if ( chosen.size >= sample.n ) break; chosen.add(s); }
      picked.push(...chosen);
    }
    // Only the fields the shapes and the right answer use: the test renders every shape from them.
    const FIELDS = ["key", "name", "level", "school", "classes", "ritual", "casting_time", "range_text", "duration", "concentration", "verbal", "somatic",
      "material", "material_specified", "desc", "higher_level", "saving_throw_ability", "attack_roll", "damage_roll", "damage_types", "shape_type", "shape_size"];
    const fixture = picked.map(s => ({ ...Object.fromEntries(FIELDS.map(f => [f, s[f] ?? null])),
      school: { name: s.school?.name ?? null, key: s.school?.key ?? null }, classes: (s.classes ?? []).map(c => ({ name: c.name })),
      document: { key: s.document?.key, name: s.document?.name, publisher: { name: s.document?.publisher?.name } } }));
    writeFileSync(sample.file, JSON.stringify({ attribution: DOCUMENTS, source: "https://api.open5e.com/v2/spells/", spells: fixture }, null, 1) + "\n");
    console.log(`${fixture.length} spells written to ${sample.file}`);
  }

  const results = {};
  const misses = {};
  for ( const shape of Object.keys(SHAPES) ) {
    results[shape] = { spells: 0, perfect: 0, fields: {}, misses: {} };
    for ( const s of spells ) {
      const { fields, misses: m } = compare(s, SHAPES[shape](s));
      const r = results[shape];
      r.spells++;
      if ( !m.length ) r.perfect++;
      for ( const f of fields ) {
        r.fields[f] ??= { tried: 0, ok: 0 };
        r.fields[f].tried++;
        if ( !m.some(x => x.key === f) ) r.fields[f].ok++;
      }
      for ( const x of m ) ((misses[shape] ??= {})[x.key] ??= []).push({ key: s.key, want: x.want, have: x.have });
    }
  }
  const pct = (a, b) => b ? `${Math.round(100 * a / b)} %` : "—";
  const lines = [`# Lecteur de texte contre des pages web (${new Date().toISOString().slice(0, 10)})`, "",
    `Généré par \`tools/corpus-web.mjs\` : ${spells.length} sorts sous licence ouverte (${Object.entries(DOCUMENTS).map(([k, v]) => `${k} : ${v}`).join(" ; ")}), mis en forme comme les pages les affichent, lus par \`readText\`, comparés aux champs de l'API Open5e.`, ""];
  const keys = [...new Set(Object.values(results).flatMap(r => Object.keys(r.fields)))];
  lines.push(`| Champ | ${Object.keys(SHAPES).join(" | ")} |`, `|---|${Object.keys(SHAPES).map(() => "---").join("|")}|`);
  lines.push(`| **sort entier juste** | ${Object.values(results).map(r => `${pct(r.perfect, r.spells)} (${r.perfect}/${r.spells})`).join(" | ")} |`);
  for ( const k of keys ) lines.push(`| ${k} | ${Object.values(results).map(r => r.fields[k] ? `${pct(r.fields[k].ok, r.fields[k].tried)} (${r.fields[k].ok}/${r.fields[k].tried})` : "—").join(" | ")} |`);
  lines.push("", "## Erreurs (dix exemples par champ et par forme)", "");
  for ( const [shape, byKey] of Object.entries(misses) ) {
    lines.push(`### ${shape}`, "");
    for ( const [k, list] of Object.entries(byKey) ) {
      lines.push(`- **${k}** (${list.length}) : ${list.slice(0, 10).map(x => `\`${x.key}\` attendu ${JSON.stringify(x.want)}, lu ${JSON.stringify(x.have)}`).join(" ; ")}`);
    }
    lines.push("");
  }
  if ( out ) writeFileSync(out, lines.join("\n") + "\n");
  console.log(lines.slice(4, 6 + keys.length + 1).join("\n"));
}
