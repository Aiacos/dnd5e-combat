/**
 * The header of a pasted text: what kind of thing it describes (a spell, a magic item, a feature — or a creature stat block,
 * recognized and left for later), and the fields a header states — level, school, casting time, range, components, duration for
 * a spell; category, rarity, attunement, charges for a magic item. Located by LABELS, not by lines: a copy from a PDF breaks
 * lines anywhere, the labels stay.
 *
 * Values are the reader's own neutral words (units in feet, keys of the lexicon); turning them into a system's item data is the
 * caller's work. English and French.
 *
 * Pure.
 */

import { alternation, keyOf, toFeet, NUMBER as NUM } from "./lexicon.mjs";

const SCHOOL = alternation("school");
const RARITY = alternation("rarity");

const LABELS = {
  // "Level: 1st", "School: Enchantment": pages that give the level and the school as fields of their own (a column layout).
  level: /\bLevel\s*:\s*/i,
  school: /\bSchool\s*:\s*/i,
  attackSave: /\bAttack\/Save\s*:\s*/i,
  damageEffect: /\bDamage\/Effect\s*:\s*/i,
  activation: /\b(?:Casting Time|Temps d'incantation)\s*:\s*/i,
  range: /\b(?:Range(?:\/Area)?|Portée)\s*:\s*/i,
  components: /\b(?:Components?|Composantes?)\s*:\s*/i,
  duration: /\b(?:Duration|Durée)\s*:\s*/i
};

const ITEM_CATEGORIES = [
  ["wondrous", /\b(?:Wondrous Item|Objet merveilleux)\b/i],
  ["weapon", /\b(?:Weapon|Arme)\b/i],
  ["armor", /\b(?:Armor|Armure|Shield|Bouclier)\b/i],
  ["ring", /\b(?:Ring|Anneau)\b/i],
  ["potion", /\bPotion\b/i],
  ["rod", /\b(?:Rod|Sceptre)\b/i],
  ["staff", /\b(?:Staff|Bâton)\b/i],
  ["wand", /\b(?:Wand|Baguette)\b/i],
  ["scroll", /\b(?:Scroll|Parchemin)\b/i]
];

/** The longest value an unparsed last label can take (a header value is a few words). */
const LAST_VALUE_MAX = 80;

/**
 * Metadata a page prints after a description: the classes or lists that have the spell, its source, its tags. Not rules, not
 * description: a paragraph that starts with one of these labels, at the end of the text.
 */
const TRAILER = /^(?:Classes?|Subclasses?|Spell Lists?|Available For|Sources?|Tags?|Classes?\s*\/\s*Subclasses?)\s*[:.]/i;
/** §614: a heading left alone at the end of a paste ("Spell Lists", "Actions"): a few capitalised words, no sentence. */
const LONE_HEADING = /^(?:[A-Z][A-Za-z'’-]*)(?: (?:[A-Z][A-Za-z'’-]*|of|and|the|a|for|to)){0,4}$/;

const span = (start, text) => ({ fragment: text, start, end: start + text.length });

/** What a text describes: `{ nature: "spell"|"equipment"|"feat"|"creature", sure }`. A text with no header is a feature, unsure. */
export function detectNature(text) {
  const s = String(text ?? "");
  const head = s.slice(0, 600);
  if ( (/\b(?:Armor Class|AC) \d+/.test(head) && /\b(?:Hit Points|HP) \d+/.test(head)) || (/\bCA \d+/.test(head) && /\bPV \d+/.test(head)) ) {
    // §612: a short summon spell prints its creature's block within the first lines; a full spell header before the block wins.
    const before = head.slice(0, head.search(/\b(?:Armor Class|AC|CA) \d+/));
    const spellFirst = levelAndSchool(before) && ([LABELS.activation, LABELS.range, LABELS.components, LABELS.duration].filter(re => re.test(before)).length >= 2);
    if ( !spellFirst ) return { nature: "creature", sure: true };
  }
  const labels = [LABELS.activation, LABELS.range, LABELS.components, LABELS.duration].filter(re => re.test(head)).length;
  if ( levelAndSchool(head) || (labels >= 2) ) return { nature: "spell", sure: !!levelAndSchool(head) && (labels >= 2) };
  if ( itemLine(head) ) return { nature: "equipment", sure: true };
  return { nature: "feat", sure: false };
}

/** "Level 3 Evocation (Wizard)", "3rd-level evocation (ritual)", "Evocation Cantrip", "Évocation de niveau 3", "niveau 3 - évocation". */
function levelAndSchool(text) {
  const forms = [
    // "Level 3 Evocation (Wizard)", and the way some web tools print it: "level 0 - evocation", "Level 2, Conjuration".
    // A site may print "Level 2 Enchantment Spell (ritual) (Bard, Cleric)" and glue its own key after it ("SpellSRD-2024").
    // A word that goes on after the match is checked below with its real case: "cantrips" is another word, "CantripA5E-AG" is a key.
    [new RegExp(String.raw`\bLevel (\d)\s*(?:[-,:]\s*)?(${SCHOOL})(?: Spell)?((?: \([^)]*\))*)`, "i"), m => ({ level: Number(m[1]), school: m[2], note: m[3] })],
    [new RegExp(String.raw`\b(\d)(?:st|nd|rd|th)[- ]level (${SCHOOL})\b(?: \(([^)]*)\))?`, "i"), m => ({ level: Number(m[1]), school: m[2], note: m[3] })],
    [new RegExp(String.raw`(?<![A-Za-zÀ-ÿ])(${SCHOOL}) cantrip((?: \([^)]*\))*)`, "i"), m => ({ level: 0, school: m[1], note: m[2] })],
    [new RegExp(String.raw`(?<![A-Za-zÀ-ÿ])(${SCHOOL}) (?:de )?niveau (\d)\b(?: \(([^)]*)\))?`, "i"), m => ({ level: Number(m[2]), school: m[1], note: m[3] })],
    [new RegExp(String.raw`\bniveau (\d)\s*[-,]\s*(${SCHOOL})\b(?: \(([^)]*)\))?`, "i"), m => ({ level: Number(m[1]), school: m[2], note: m[3] })],
    [new RegExp(String.raw`\b(?:sort mineur|tour de magie) (?:d'|de )(${SCHOOL})\b(?: \(([^)]*)\))?`, "i"), m => ({ level: 0, school: m[1], note: m[2] })],
    [new RegExp(String.raw`(?<![A-Za-zÀ-ÿ])(${SCHOOL}),? (?:sort mineur|tour de magie)\b(?: \(([^)]*)\))?`, "i"), m => ({ level: 0, school: m[1], note: m[2] })]
  ];
  for ( const [re, shape] of forms ) {
    const m = re.exec(text);
    if ( !m || /^[a-zà-ÿ]/.test(text.slice(m.index + m[0].length)) ) continue;
    const v = shape(m);
    const school = keyOf("school", v.school);
    if ( !school ) continue;
    return { level: v.level, school, ritual: /\b(?:ritual|rituel)\b/i.test(v.note ?? ""), ...span(m.index, m[0]) };
  }
  return null;
}

/** "Wondrous Item, Rare (Requires Attunement)", "Weapon (Longsword), Uncommon", "Objet merveilleux, rare (harmonisation requise)". */
function itemLine(text) {
  const re = new RegExp(String.raw`\b((?:Wondrous Item|Objet merveilleux|Weapon|Arme|Armor|Armure|Shield|Bouclier|Ring|Anneau|Potion|Rod|Sceptre|Staff|Bâton|Wand|Baguette|Scroll|Parchemin)(?: \(([^)]*)\))?),? (${RARITY})\b(?: \(([^)]*)\))?`, "i");
  const m = re.exec(text);
  if ( !m ) return null;
  const category = ITEM_CATEGORIES.find(([, pattern]) => pattern.test(m[1]))?.[0] ?? "wondrous";
  const rarity = keyOf("rarity", m[3]);
  const note = m[4] ?? "";
  const attunement = /\b(?:requires attunement|harmonisation requise|nécessite un lien|lien requis)\b/i.test(note);
  return { category, base: m[2] ?? null, rarity, attunement, attunementNote: attunement ? note : null, ...span(m.index, m[0]) };
}

function parseActivation(value) {
  const v = value.trim();
  const m = /^(?:(\d+) )?(bonus action|action bonus|action|reaction|réaction|minutes?|hours?|heures?)\b(?:\s*(?:or|ou)\s*(?:ritual|rituel))?\s*(?:,\s*(.*))?/i.exec(v);
  if ( !m ) return null;
  const word = m[2].toLowerCase();
  const type = /bonus/.test(word) ? "bonus" : /^r[ée]action/.test(word) ? "reaction" : /^minute/.test(word) ? "minute" : /^(?:hour|heure)/.test(word) ? "hour" : "action";
  return { type, value: ["minute", "hour"].includes(type) ? Number(m[1] ?? 1) : null, condition: (m[3] ?? "").trim(),
    // "1 Action or Ritual", and "1 Action Ritual" (a page that marks a ritual with a labelled icon).
    ritual: /\b(?:ritual|rituel)\b/i.test(v) };
}

function parseRange(value) {
  const v = value.trim();
  if ( /^(?:self|personnelle)\b/i.test(v) ) return { units: "self", value: null, converted: false, area: /\(([^)]*)\)/.exec(v)?.[1] ?? null };
  if ( /^(?:touch|contact)\b/i.test(v) ) return { units: "touch", value: null, converted: false };
  if ( /^(?:sight|vue|champ de vision)\b/i.test(v) ) return { units: "spec", value: null, converted: false, special: v };
  if ( /^(?:unlimited|illimitée)\b/i.test(v) ) return { units: "any", value: null, converted: false };
  const m = new RegExp(String.raw`^(${NUM}) (feet|foot|ft\.?|mètres?|m|miles?|km)\b`, "i").exec(v);
  if ( !m ) return /^(?:special|spéciale)\b/i.test(v) ? { units: "spec", value: null, converted: false, special: v } : null;
  if ( /^miles?$/i.test(m[2]) ) return { units: "mi", value: Number(m[1].replace(",", ".")), converted: false };
  const feet = toFeet(m[1], m[2]);
  return { units: "ft", value: feet.feet, converted: feet.converted };
}

function parseLevel(value) {
  const m = /^(?:(\d)(?:st|nd|rd|th)?\b|(cantrip))/i.exec(value.trim());
  return m ? { value: m[2] ? 0 : Number(m[1]), length: m[0].length } : null;
}

function parseSchool(value) {
  const m = new RegExp(String.raw`^(${SCHOOL})\b`, "i").exec(value.trim());
  const key = m ? keyOf("school", m[1]) : null;
  return key ? { value: key, length: m[0].length } : null;
}

/** What a column layout says beside the header ("CHA Save", "Debuff"): consumed so it is not read as the description. */
const parseNote = value => ({ value: value.trim() });

function parseComponents(value) {
  const m = /^((?:[VSM](?:,\s*|\s+|$|(?= ?\()))+)\s*(?:\(([^)]*)\))?/.exec(value.trim());
  if ( !m ) return null;
  const letters = m[1].toUpperCase();
  return { vocal: letters.includes("V"), somatic: letters.includes("S"), material: letters.includes("M"), materials: (m[2] ?? "").trim(),
    length: m[0].length };
}

const DURATION = new RegExp(String.raw`^(Concentration,? (?:up to |jusqu'à )?)?(?:(instantaneous|instantanée?)|(until dispelled(?: or triggered)?|jusqu'à dissipation(?: ou déclenchement)?)|(special|spéciale?)|(permanent|permanente)|(${NUM}) (rounds?|minutes?|hours?|heures?|days?|jours?|years?|ans?))`, "i");

function parseDuration(value) {
  const m = DURATION.exec(value.trim());
  if ( !m ) return null;
  const concentration = !!m[1];
  let units = "spec", amount = null;
  if ( m[2] ) units = "inst";
  else if ( m[3] ) units = "disp";
  else if ( m[5] ) units = "perm";
  else if ( m[6] ) {
    amount = Number(m[6].replace(",", "."));
    const w = m[7].toLowerCase();
    units = /^round/.test(w) ? "round" : /^minute/.test(w) ? "minute" : /^(?:hour|heure)/.test(w) ? "hour" : /^(?:day|jour)/.test(w) ? "day" : "year";
  }
  return { units, value: amount, concentration, length: m[0].length };
}

/**
 * §614: where a second item pasted after the first starts in a body: its "Casting Time:" label, back to the end of the sentence
 * before its name and level line ("… Fire damage. Cinder Spray Level 2 Evocation Casting Time: …"). -1 when there is none.
 * @param {string} body   the body of the first item
 */
export function secondItemAt(body) {
  const label = /\b(?:Casting Time|Temps d'incantation)\s*:/i.exec(body);
  if ( !label ) return -1;
  const before = body.slice(0, label.index);
  const ends = [...before.matchAll(/[.!?)](?=\s)/g)];
  const from = ends.length ? ends.at(-1).index + 1 : 0;
  const head = before.slice(from);
  if ( !levelAndSchool(head) ) return -1;
  return from + (head.length - head.trimStart().length);
}

/**
 * The header of a text.
 * @param {string} text   a cleaned text (`normalizeText`)
 * @returns {{
 *   nature: "spell"|"equipment"|"feat"|"creature", sure: boolean, name: object|null, fields: Record<string, object>,
 *   trailer: Array<{label: string, value: string, fragment: string, start: number, end: number}>,
 *   body: {text: string, start: number, end: number}
 * }}
 *   Each field carries its value(s), the `fragment` it was read from, `start` / `end` in the text, and `confidence`
 *   ("exact": the label and a value of the expected form; "guess": the label was found, the value was not in a known form).
 *   `body`: the description, after the header and before the trailing metadata (`trailer`: "Classes: …", "Source: …").
 */
export function readHeader(text) {
  const s = String(text ?? "");
  const { nature, sure } = detectNature(s);
  const fields = {};
  let bodyStart = 0;
  let nameEnd = null;

  if ( nature === "spell" ) {
    const kind = levelAndSchool(s.slice(0, 600));
    if ( kind ) {
      fields.level = { value: kind.level, fragment: kind.fragment, start: kind.start, end: kind.end, confidence: "exact" };
      fields.school = { value: kind.school, fragment: kind.fragment, start: kind.start, end: kind.end, confidence: "exact" };
      if ( kind.ritual ) fields.ritual = { value: true, fragment: kind.fragment, start: kind.start, end: kind.end, confidence: "exact" };
      nameEnd = kind.start;
      bodyStart = kind.end;
    }
    const found = Object.entries(LABELS).map(([key, re]) => {
      const m = re.exec(s);
      return m ? { key, at: m.index, valueAt: m.index + m[0].length } : null;
    }).filter(Boolean).sort((a, b) => a.at - b.at);
    if ( found.length && (nameEnd === null) ) nameEnd = found[0].at;
    found.forEach((label, i) => {
      const next = found[i + 1]?.at ?? null;
      const paragraphEnd = s.indexOf("\n", label.valueAt);
      const limit = next ?? ((paragraphEnd < 0) ? s.length : paragraphEnd);
      const raw = s.slice(label.valueAt, limit);
      const parsed = { activation: parseActivation, range: parseRange, components: parseComponents, duration: parseDuration, level: parseLevel,
        school: parseSchool, attackSave: parseNote, damageEffect: parseNote }[label.key](raw);
      // The level and the school already read in one line ("Level 2 Evocation") are not read again.
      if ( ["level", "school"].includes(label.key) && fields[label.key] ) return;
      // The last label has no next label to stop at: its value ends where its known form ends (or at the paragraph).
      let length = raw.length;
      if ( next === null ) {
        if ( parsed?.length ) length = parsed.length;
        else if ( label.key === "range" && parsed ) length = (/^[^.\n]*?(?=\s[A-ZÀ-Ý][a-zà-ÿ]+ )/.exec(raw)?.[0] ?? raw).length;
        // A value in no known form: it stops at the end of its sentence, never later — the description that follows is not a value.
        else if ( !parsed ) {
          length = Math.min(raw.length, /^[^\n]*?[.!?](?=\s|$)/.exec(raw)?.[0].length ?? raw.length);
          if ( length > LAST_VALUE_MAX ) length = (raw.lastIndexOf(" ", LAST_VALUE_MAX) > 0) ? raw.lastIndexOf(" ", LAST_VALUE_MAX) : LAST_VALUE_MAX;
        }
      }
      const fragment = raw.slice(0, length).trim();
      const { length: _l, ...value } = parsed ?? {};
      fields[label.key] = { ...(parsed ? value : { raw: fragment }), fragment, start: label.valueAt, end: label.valueAt + length,
        confidence: parsed ? "exact" : "guess" };
      bodyStart = Math.max(bodyStart, label.valueAt + length);
      if ( (label.key === "activation") && parsed?.ritual && !fields.ritual ) {
        fields.ritual = { value: true, fragment, start: label.valueAt, end: label.valueAt + length, confidence: "exact" };
      }
    });
    // "Components: V, S, M *" and further down "* - (a drop of blood)": the material in a footnote.
    if ( fields.components?.material && !fields.components.materials ) {
      const note = /^(?:\*\s*-?|-)\s*\(([^)]*)\)/m.exec(s);   // "* - (…)", or "- (…)" once Markdown bullets are cleaned
      if ( note ) fields.components.materials = note[1].trim();
    }
    if ( fields.duration?.concentration ) {
      fields.concentration = { value: true, fragment: fields.duration.fragment, start: fields.duration.start, end: fields.duration.end, confidence: "exact" };
    }
  } else if ( nature === "equipment" ) {
    const line = itemLine(s.slice(0, 600));
    const at = { fragment: line.fragment, start: line.start, end: line.end, confidence: "exact" };
    fields.category = { value: line.category, base: line.base, ...at };
    if ( line.rarity ) fields.rarity = { value: line.rarity, ...at };
    fields.attunement = { value: line.attunement, note: line.attunementNote, ...at };
    nameEnd = line.start;
    bodyStart = line.end;
    const charges = /\b(?:has|possède|a) (\d+) charges\b/i.exec(s);
    if ( charges ) {
      fields.charges = { value: Number(charges[1]), fragment: charges[0], start: charges.index, end: charges.index + charges[0].length, confidence: "exact" };
      const regain = /\bregains (\d+d\d+(?:\s*\+\s*\d+)?|all)(?: of its)? expended charges (?:daily )?at (dawn|dusk)\b/i.exec(s)
        ?? /\brécupère (\d+d\d+(?:\s*\+\s*\d+)?|toutes ses) charges[^.]*?\b(?:à l')?(aube|crépuscule)\b/i.exec(s);
      if ( regain ) {
        fields.recharge = { formula: /^(?:all|toutes)/i.test(regain[1]) ? null : regain[1].replace(/\s+/g, ""), period: /dawn|aube/i.test(regain[2]) ? "dawn" : "dusk",
          fragment: regain[0], start: regain.index, end: regain.index + regain[0].length, confidence: "exact" };
      }
    }
  }

  // The name: what stands before the first header element, when it is short enough to be a title. A feature: "Name. Text…".
  let name = null;
  if ( (nameEnd !== null) && (nameEnd > 0) ) {
    // The first line: a page may print the book and the page under the name ("PHB'24" / "p245").
    let title = s.slice(0, nameEnd).trim().split("\n")[0].replace(/[.:,-]+$/, "").trim()
      .replace(/\s+[A-Z][A-Za-z0-9]*['’]?\d*\s+(?:p\.?\s?|page\s)\d+$/, "").trim();
    // §614: the name pasted twice ("Ash Bolt" above "Ash Bolt"), its lines joined by the cleaning: one name.
    const twice = /^(.+?)\s+\1$/i.exec(title);
    if ( twice ) title = twice[1];
    if ( title && (title.length <= 80) && !/[.!?]/.test(title) ) name = { value: title, fragment: title, start: s.indexOf(title), end: s.indexOf(title) + title.length, confidence: "exact" };
  } else if ( nature === "feat" ) {
    const firstLine = s.split("\n")[0];
    const lead = /^([A-ZÀ-Ý][^.!?:\n]{1,60})\.\s+(?=\S)/.exec(s);
    if ( (firstLine.length <= 60) && s.includes("\n") && !/[.!?]$/.test(firstLine) ) {
      name = { value: firstLine.trim(), fragment: firstLine, start: 0, end: firstLine.length, confidence: "guess" };
      bodyStart = firstLine.length;
    } else if ( lead && (lead[1].split(/\s+/).length <= 6) ) {
      name = { value: lead[1].trim(), fragment: lead[1], start: 0, end: lead[1].length, confidence: "guess" };
      bodyStart = lead[0].length;
    }
  }
  while ( /[\s.:]/.test(s[bodyStart] ?? "") && (bodyStart < s.length) ) bodyStart++;
  // Trailing metadata paragraphs ("Classes: Druid, Ranger"): kept apart, out of the body.
  const trailer = [];
  let bodyEnd = s.length;
  for ( ;; ) {
    const cut = s.lastIndexOf("\n", bodyEnd - 1);
    const start = cut + 1;
    const paragraph = s.slice(start, bodyEnd);
    if ( start <= bodyStart ) break;
    const label = TRAILER.exec(paragraph);
    const lone = !label && !trailer.length && LONE_HEADING.test(paragraph.trim());
    if ( !label && !lone ) break;
    const sep = label ? label[0].length : paragraph.length;
    trailer.unshift({ label: paragraph.slice(0, label ? sep - 1 : sep).trim(), value: paragraph.slice(sep).trim(), ...span(start, paragraph) });
    bodyEnd = Math.max(bodyStart, cut);
  }
  // §614: the same, joined to the last sentence by the cleaning ("… Fire damage. Spell Lists. Sorcerer, Wizard", "… damage. Actions").
  if ( !trailer.length ) {
    const tail = /[.!?]\s+((?:Classes?|Subclasses?|Spell Lists?|Available For|Sources?|Tags?)\s*[:.]\s*[^.!?]*|[A-Z][A-Za-z'’-]*(?: (?:[A-Z][A-Za-z'’-]*|of|and|the|a|for|to)){0,4})\s*$/
      .exec(s.slice(bodyStart, bodyEnd));
    if ( tail ) {
      const start = bodyStart + tail.index + tail[0].indexOf(tail[1]);
      const label = TRAILER.exec(tail[1]);
      trailer.push({ label: (label ? tail[1].slice(0, label[0].length - 1) : tail[1]).trim(), value: label ? tail[1].slice(label[0].length).trim() : "", ...span(start, tail[1]) });
      bodyEnd = start;
      while ( (bodyEnd > bodyStart) && /\s/.test(s[bodyEnd - 1]) ) bodyEnd--;
    }
  }
  return { nature, sure, name, fields, trailer, body: { text: s.slice(bodyStart, bodyEnd), start: bodyStart, end: bodyEnd } };
}
